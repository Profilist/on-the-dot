/**
 * An in-memory stand-in for the daily-mode server, so the game runs with no
 * backend (VITE_DAILY_API=mock). It plays by the server's own rules: it uses
 * the same pure game, matcher and anchor modules as the edge functions, with a
 * small fake list. State lives in memory, so a reload starts over.
 *
 * Knobs (env): VITE_MOCK_VARIANT=timed|untimed (default timed),
 * VITE_MOCK_GUESS_SECONDS (default GUESS_SECONDS). For the error screens, add
 * ?mock=no_puzzle | not_live | network to the URL.
 */
import {
  GUESS_GRACE_SECONDS,
  GUESS_SECONDS,
  MAX_GUESSES,
  RESET_TIME_ZONE,
  type CategoryInfo,
  type GuessResult,
  type PuzzleInfo,
  type SessionState,
  type TimerVariant,
} from '../../supabase/functions/_shared/contracts.ts'
import {
  buildGameList,
  guessDeadline,
  hitItems,
  isFinished,
  judgeGuess,
  judgementToResult,
  percent,
  recordGuess,
  settleTimeouts,
  type ClockConfig,
  type ListItem,
  type PlayState,
} from '../../supabase/functions/_shared/game.ts'
import { resolveAnchorClue } from '../../supabase/functions/_shared/anchor.ts'
import { normalizeTitle, withFuzzyFlags } from '../utils/titleMatcher'
import { DailyApiError, type DailyApi } from './dailyApi'

export interface MockOptions {
  variant: TimerVariant
  guessSeconds: number
  /** Fail every call this way, to see the error screens. */
  failWith?: 'no_puzzle' | 'not_live' | 'network'
  /** Simulated round trip. */
  latencyMs?: number
}

export function mockOptionsFromEnv(): MockOptions {
  const env = import.meta.env
  const seconds = Number(env.VITE_MOCK_GUESS_SECONDS)
  let failWith: MockOptions['failWith']
  try {
    const q = new URLSearchParams(window.location.search).get('mock')
    if (q === 'no_puzzle' || q === 'not_live' || q === 'network') failWith = q
  } catch {
    /* no window (tests) */
  }
  return {
    variant: env.VITE_MOCK_VARIANT === 'untimed' ? 'untimed' : 'timed',
    guessSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : GUESS_SECONDS,
    failWith,
  }
}

// ---------------------------------------------------------------------------
// The fake list: planets, moons and other things in the sky, by made-up
// sightings. Only some ranks are filled; the board doesn't mind.
// ---------------------------------------------------------------------------

const CATEGORY: CategoryInfo = {
  slug: 'mock-sky',
  displayName: 'things in the night sky (mock)',
  metricLabel: 'sightings',
  metricFormat: 'compact',
  asOf: '2026-11-30T23:00:00Z',
  sourceNote: 'Mock data for local play. Not endorsed by Steam or anyone.',
}

const RANKED: Array<[number, string, number, string[]?]> = [
  [1, 'The Moon', 98_000_000, ['Moon']],
  [2, 'The Sun', 95_000_000, ['Sun']],
  [3, 'Venus', 61_000_000],
  [4, 'Mars', 55_000_000],
  [5, 'Jupiter', 52_000_000],
  [6, 'Big Dipper', 40_000_000, ['Ursa Major']],
  [7, 'Orion', 38_000_000],
  [8, 'Saturn', 33_000_000],
  [9, 'Polaris', 30_000_000, ['North Star']],
  [10, 'Milky Way', 29_000_000],
  [18, 'Sirius', 21_000_000],
  [25, 'Pleiades', 16_500_000, ['Seven Sisters']],
  [33, 'Mercury', 12_400_000],
  [41, 'Betelgeuse', 9_800_000],
  [50, 'Andromeda Galaxy', 7_700_000, ['Andromeda']],
  [58, 'Cassiopeia', 6_100_000],
  [66, 'Vega', 4_900_000],
  [73, 'International Space Station', 4_200_000, ['ISS', 'Space Station']],
  [79, 'Arcturus', 3_600_000],
  [84, 'Halley’s Comet', 3_100_000, ["Halley's Comet", 'Halleys Comet']],
  [88, 'Uranus', 2_700_000],
  [90, 'Neptune', 2_450_000],
  [91, 'Aldebaran', 2_300_000],
  [92, 'Antares', 2_190_000],
  [93, 'Rigel', 2_050_000],
  [94, 'Deneb', 1_930_000],
  [95, 'Altair', 1_820_000],
  [96, 'Spica', 1_700_000],
  [97, 'Canopus', 1_610_000],
  [98, 'Capella', 1_520_000],
  [99, 'Procyon', 1_440_000],
  [100, 'Fomalhaut', 1_380_000],
]

const OFF_LIST = [
  'Pluto', 'Ceres', 'Eris', 'Titan', 'Europa', 'Ganymede', 'Callisto', 'Io', 'Phobos', 'Deimos',
  'Hubble', 'Starlink', 'Comet Hale-Bopp', 'Crab Nebula', 'Orion Nebula', 'Southern Cross',
  'Little Dipper', 'Draco', 'Leo', 'Scorpius', 'Alpha Centauri', 'Proxima Centauri', 'Bellatrix',
  'Mintaka', 'Alnilam', 'Alnitak', 'Castor', 'Pollux', 'Regulus', 'Mizar', 'Alcor', 'Triangulum Galaxy',
  'Magellanic Clouds', 'Aurora Borealis', 'Northern Lights', 'Zodiacal Light',
]

function buildList() {
  const entries = withFuzzyFlags(
    RANKED.map(([, title, , aliases = []], id) => ({ id, normalized: [title, ...aliases].map(normalizeTitle) })),
  )
  const items: ListItem[] = RANKED.map(([rank, title, metricValue], id) => ({
    id,
    rank,
    title,
    metricValue,
    fuzzyOk: entries[id].fuzzyOk,
    normalized: entries[id].normalized,
  }))
  return buildGameList(items, OFF_LIST.map(normalizeTitle))
}

/** A fake crowd: famous picks are common, picks near the dot are rare. */
function crowdShare(rank: number): number {
  return Math.round(Math.max(0.3, 62 * Math.exp(-rank / 22)) * 10) / 10
}

// ---------------------------------------------------------------------------
// The day: 11:59 PM in RESET_TIME_ZONE, like puzzle_date_for() in SQL.
// ---------------------------------------------------------------------------

function nyParts(at: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: RESET_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') }
}

/** The instant the reset zone's wall clock reads y-m-d h:min. */
function nyInstant(y: number, m: number, d: number, h: number, min: number): Date {
  let guess = Date.UTC(y, m - 1, d, h, min)
  for (let i = 0; i < 2; i++) {
    const p = nyParts(new Date(guess))
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min)
    guess += Date.UTC(y, m - 1, d, h, min) - shown
  }
  return new Date(guess)
}

export function mockPuzzle(now: Date): PuzzleInfo {
  const p = nyParts(now)
  // From 11:59 PM the next day's puzzle is live.
  const rolled = p.h === 23 && p.min >= 59
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d + (rolled ? 1 : 0)))
  const y = day.getUTCFullYear()
  const m = day.getUTCMonth() + 1
  const d = day.getUTCDate()
  const puzzleDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const launch = Date.UTC(2026, 11, 1)
  return {
    puzzleNo: Math.max(1, Math.round((day.getTime() - launch) / 86_400_000) + 1),
    puzzleDate,
    endsAt: nyInstant(y, m, d, 23, 59).toISOString(),
  }
}

// ---------------------------------------------------------------------------

interface MockSession {
  id: string
  anonId: string
  puzzle: PuzzleInfo
  play: PlayState
  hintUsed: boolean
}

export function createMockApi(opts: MockOptions): DailyApi {
  const list = buildList()
  const clock: ClockConfig = { guessSeconds: opts.guessSeconds, graceSeconds: GUESS_GRACE_SECONDS }
  const sessions = new Map<string, MockSession>()
  const latency = opts.latencyMs ?? 250
  const PLAYERS = 1_284

  const anchorClue = resolveAnchorClue({
    puzzleClue: null,
    snapshotClue: null,
    items: list.items,
    metricLabel: CATEGORY.metricLabel,
    metricFormat: CATEGORY.metricFormat,
  })

  const wait = () => new Promise((r) => setTimeout(r, latency))

  async function gate(): Promise<Date> {
    await wait()
    if (opts.failWith === 'network') throw new DailyApiError('network', 'Could not reach the server.')
    if (opts.failWith === 'no_puzzle') throw new DailyApiError('no_puzzle_today', 'No puzzle is scheduled for today.', 503)
    return new Date()
  }

  function settle(s: MockSession, now: Date): GuessResult[] {
    const { state, added } = settleTimeouts(s.play, now, clock)
    s.play = state
    return added
  }

  function toState(s: MockSession, now: Date): SessionState {
    const finished = isFinished(s.play)
    return {
      sessionId: s.id,
      puzzle: s.puzzle,
      variant: s.play.variant,
      category: CATEGORY,
      anchorClue: s.hintUsed || finished ? anchorClue : null,
      hintUsed: s.hintUsed,
      guesses: s.play.guesses,
      status: finished ? 'finished' : 'playing',
      score: s.play.score,
      guessDeadline: finished ? null : (guessDeadline(s.play, clock)?.toISOString() ?? null),
      guessClockSeconds: clock.guessSeconds,
      serverNow: now.toISOString(),
    }
  }

  function owned(anonId: string, sessionId: string): MockSession {
    const s = sessions.get(sessionId)
    if (!s || s.anonId !== anonId) throw new DailyApiError('session_not_found', 'No such session.', 404)
    return s
  }

  const keyOf = (anonId: string, puzzleNo: number) => `${anonId}:${puzzleNo}`
  const byPlayer = new Map<string, string>()

  return {
    async today({ anonId }) {
      const now = await gate()
      const puzzle = mockPuzzle(now)
      const id = byPlayer.get(keyOf(anonId, puzzle.puzzleNo))
      const s = id ? sessions.get(id) : undefined
      if (s) settle(s, now)
      return { puzzle, session: s ? toState(s, now) : null, serverNow: now.toISOString() }
    },

    async start({ anonId, puzzleNo }) {
      const now = await gate()
      const puzzle = mockPuzzle(now)
      if (opts.failWith === 'not_live' || puzzleNo !== puzzle.puzzleNo) {
        throw new DailyApiError('puzzle_not_live', `Puzzle #${puzzleNo} is not today's puzzle.`, 409)
      }
      const key = keyOf(anonId, puzzle.puzzleNo)
      let s = sessions.get(byPlayer.get(key) ?? '')
      if (!s) {
        s = {
          id: crypto.randomUUID(),
          anonId,
          puzzle,
          play: { variant: opts.variant, guesses: [], score: 0, clockStartedAt: now },
          hintUsed: false,
        }
        sessions.set(s.id, s)
        byPlayer.set(key, s.id)
      } else {
        settle(s, now)
      }
      return { session: toState(s, now) }
    },

    async hint({ anonId, sessionId }) {
      const now = await gate()
      const s = owned(anonId, sessionId)
      settle(s, now)
      if (!isFinished(s.play)) s.hintUsed = true
      return { session: toState(s, now) }
    },

    async guess({ anonId, sessionId, text }) {
      const now = await gate()
      const s = owned(anonId, sessionId)
      const added = settle(s, now)
      let result: GuessResult
      if (added.length > 0) {
        result = added[added.length - 1]
      } else {
        if (isFinished(s.play)) throw new DailyApiError('session_finished', 'This game is over.', 409)
        const started = s.play.clockStartedAt ?? now
        const judgement = judgeGuess(text, list, hitItems(s.play.guesses, list))
        const crowd = judgement.outcome === 'hit' ? crowdShare(judgement.item.rank) : null
        result = judgementToResult(judgement, text.trim(), s.play.guesses.length, now.getTime() - started.getTime(), crowd)
        s.play = recordGuess(s.play, result, now)
      }
      return { result, session: toState(s, now) }
    },

    async reveal({ anonId, sessionId }) {
      const now = await gate()
      const s = owned(anonId, sessionId)
      settle(s, now)
      if (s.play.guesses.length < MAX_GUESSES) throw new DailyApiError('not_finished', 'The list is revealed when your game ends.', 409)
      const histogram = Array.from({ length: 40 }, (_, i) => Math.round(220 * Math.exp(-(((i - 9) / 7) ** 2))))
      const atOrBelow = histogram.slice(0, Math.floor(s.play.score / 10) + 1).reduce((a, b) => a + b, 0)
      const players = histogram.reduce((a, b) => a + b, 0) || PLAYERS
      const found = new Set(s.play.guesses.filter((g) => g.outcome === 'hit').map((g) => g.rank))
      return {
        foundByRank: Array.from({ length: 100 }, (_, i) => crowdShare(i + 1)),
        items: list.items.filter((item) => found.has(item.rank)).map((item) => ({
          rank: item.rank,
          title: item.title,
          metricValue: item.metricValue,
          crowdPercent: crowdShare(item.rank),
        })),
        crowd: {
          players,
          scoreHistogram: histogram,
          yourPercentile: percent(atOrBelow, players) ?? 0,
          hintPercent: 37,
        },
      }
    },
  }
}
