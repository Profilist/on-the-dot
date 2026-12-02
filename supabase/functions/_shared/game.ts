/**
 * The game rules the edge functions apply: the server-held clock, judging a
 * guess, scoring, the suggestion pool and crowd percentages.
 *
 * Pure: no Deno, no database, no clock of its own (callers pass `now`), so
 * vitest can import it.
 */
import {
  GUESS_GRACE_SECONDS,
  GUESS_SECONDS,
  MAX_GUESSES,
  type GuessResult,
  type TimerVariant,
} from './contracts.ts'
import { compactTitle, matchGuess, normalizeTitle, type MatchEntry } from './matcher.ts'

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

export interface ListItem {
  id: number
  rank: number
  title: string
  metricValue: number | null
  fuzzyOk: boolean
  /** normalizeTitle() of the title and every alias (item_aliases.normalized). */
  normalized: string[]
}

export interface GameList {
  items: ListItem[]
  entries: MatchEntry[]
  /** normalizeTitle() of every off-list candidate. */
  offList: ReadonlySet<string>
  byId: ReadonlyMap<number, ListItem>
  /** Titles are unique within a snapshot (each title is a spelling, and spellings are unique). */
  byTitle: ReadonlyMap<string, ListItem>
}

export function buildGameList(items: ListItem[], offListNormalized: Iterable<string>): GameList {
  return {
    items,
    entries: items.map((item) => ({ id: item.id, normalized: item.normalized, fuzzyOk: item.fuzzyOk })),
    offList: new Set(offListNormalized),
    byId: new Map(items.map((item) => [item.id, item])),
    byTitle: new Map(items.map((item) => [item.title, item])),
  }
}

/**
 * Every name the autocomplete may offer: item titles and off-list candidate
 * names, deduplicated by their compact spelling and sorted alphabetically, so
 * nothing about the order or the set says which are on the list.
 */
export function buildSuggestionPool(titles: readonly string[], candidateNames: readonly string[]): string[] {
  const seen = new Set<string>()
  const pool: string[] = []
  for (const name of [...titles, ...candidateNames]) {
    const trimmed = name.trim()
    const key = compactTitle(normalizeTitle(trimmed))
    if (trimmed === '' || seen.has(key)) continue
    seen.add(key)
    pool.push(trimmed)
  }
  return pool.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0))
}

// ---------------------------------------------------------------------------
// The clock
// ---------------------------------------------------------------------------

export interface ClockConfig {
  /** Seconds the player sees per guess (GUESS_SECONDS). */
  guessSeconds: number
  /** Extra seconds allowed for network lag before a guess counts as late. */
  graceSeconds: number
}

export const DEFAULT_CLOCK: ClockConfig = {
  guessSeconds: GUESS_SECONDS,
  graceSeconds: GUESS_GRACE_SECONDS,
}

export interface PlayState {
  variant: TimerVariant
  guesses: GuessResult[]
  score: number
  /** When the current guess's clock started; null once finished. */
  clockStartedAt: Date | null
}

export function isFinished(state: PlayState): boolean {
  return state.guesses.length >= MAX_GUESSES
}

/** The visible deadline for the current guess. Null when untimed or finished. */
export function guessDeadline(state: PlayState, clock: ClockConfig): Date | null {
  if (state.variant !== 'timed' || isFinished(state) || state.clockStartedAt === null) return null
  return new Date(state.clockStartedAt.getTime() + clock.guessSeconds * 1000)
}

export function timeoutResult(index: number, elapsedMs: number): GuessResult {
  return {
    index,
    text: '',
    outcome: 'timeout',
    rank: null,
    title: null,
    metricValue: null,
    crowdPercent: null,
    elapsedMs: Math.max(0, Math.round(elapsedMs)),
  }
}

/**
 * Records every timeout that is due (timed variant only): a guess whose clock
 * started more than guessSeconds + graceSeconds ago becomes a ✕. The next
 * clock starts at the previous one's visible deadline, so a player who left
 * for two minutes comes back to however many ✕ they would have seen.
 */
export function settleTimeouts(
  state: PlayState,
  now: Date,
  clock: ClockConfig,
): { state: PlayState; added: GuessResult[] } {
  if (state.variant !== 'timed' || state.clockStartedAt === null || isFinished(state)) {
    return { state, added: [] }
  }
  const visibleMs = clock.guessSeconds * 1000
  const limitMs = (clock.guessSeconds + clock.graceSeconds) * 1000
  const guesses = [...state.guesses]
  const added: GuessResult[] = []
  let started = state.clockStartedAt.getTime()
  while (guesses.length < MAX_GUESSES && now.getTime() - started > limitMs) {
    const result = timeoutResult(guesses.length, visibleMs)
    guesses.push(result)
    added.push(result)
    started += visibleMs
  }
  if (added.length === 0) return { state, added }
  const finished = guesses.length >= MAX_GUESSES
  return {
    state: { ...state, guesses, clockStartedAt: finished ? null : new Date(started) },
    added,
  }
}

/** Appends a judged guess; the next clock starts now. */
export function recordGuess(state: PlayState, result: GuessResult, now: Date): PlayState {
  const guesses = [...state.guesses, result]
  return {
    ...state,
    guesses,
    score: state.score + (result.outcome === 'hit' ? (result.rank ?? 0) : 0),
    clockStartedAt: guesses.length >= MAX_GUESSES ? null : now,
  }
}

/** Score from scratch: the sum of the ranks hit. */
export function scoreOf(guesses: readonly GuessResult[]): number {
  return guesses.reduce((sum, g) => sum + (g.outcome === 'hit' ? (g.rank ?? 0) : 0), 0)
}

// ---------------------------------------------------------------------------
// Judging a guess
// ---------------------------------------------------------------------------

export type Judgement =
  | { outcome: 'timeout' }
  | { outcome: 'hit'; item: ListItem }
  | { outcome: 'duplicate'; item: ListItem }
  | { outcome: 'miss'; offList: boolean }

/** Items already hit this session. */
export function hitItems(guesses: readonly GuessResult[], list: GameList): ListItem[] {
  const out: ListItem[] = []
  for (const g of guesses) {
    if (g.outcome !== 'hit' || g.title === null) continue
    const item = list.byTitle.get(g.title)
    if (item) out.push(item)
  }
  return out
}

/** '' (or blank) is a timeout; otherwise the strict matcher decides. */
export function judgeGuess(text: string, list: GameList, alreadyHit: readonly ListItem[]): Judgement {
  if (text.trim() === '') return { outcome: 'timeout' }
  const match = matchGuess(text, list.entries, list.offList)
  if (match.kind === 'hit') {
    const item = list.byId.get(match.id)
    if (!item) return { outcome: 'miss', offList: false }
    return alreadyHit.some((h) => h.id === item.id) ? { outcome: 'duplicate', item } : { outcome: 'hit', item }
  }
  return { outcome: 'miss', offList: match.kind === 'off_list' }
}

export function judgementToResult(
  judgement: Judgement,
  text: string,
  index: number,
  elapsedMs: number,
  crowdPercent: number | null,
): GuessResult {
  const elapsed = Math.max(0, Math.round(elapsedMs))
  switch (judgement.outcome) {
    case 'timeout':
      return timeoutResult(index, elapsed)
    case 'hit':
      return {
        index,
        text,
        outcome: 'hit',
        rank: judgement.item.rank,
        title: judgement.item.title,
        metricValue: judgement.item.metricValue,
        crowdPercent,
        elapsedMs: elapsed,
      }
    case 'duplicate':
      return {
        index,
        text,
        outcome: 'duplicate',
        rank: null,
        title: judgement.item.title,
        metricValue: null,
        crowdPercent: null,
        elapsedMs: elapsed,
      }
    case 'miss':
      return {
        index,
        text,
        outcome: 'miss',
        rank: null,
        title: null,
        metricValue: null,
        crowdPercent: null,
        elapsedMs: elapsed,
      }
  }
}

// ---------------------------------------------------------------------------
// Miss log
// ---------------------------------------------------------------------------

/** Plain Levenshtein distance over code points, stopping early past `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  const s = Array.from(a)
  const t = Array.from(b)
  if (Math.abs(s.length - t.length) > max) return max + 1
  let prev = Array.from({ length: t.length + 1 }, (_, j) => j)
  for (let i = 1; i <= s.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1))
      rowMin = Math.min(rowMin, cur[j])
    }
    if (rowMin > max) return max + 1
    prev = cur
  }
  return prev[t.length]
}

/**
 * The item whose closest spelling is nearest to the guess (compact forms),
 * if it is within about a third of the guess's length. For the alias review:
 * "tswift" near Taylor Swift is worth a look, "pizza" near it is not.
 */
export function nearestItem(guess: string, list: GameList): ListItem | null {
  const key = compactTitle(normalizeTitle(guess))
  if (key === '') return null
  const max = Math.max(2, Math.ceil(Array.from(key).length / 3))
  let best: ListItem | null = null
  let bestDistance = max + 1
  for (const item of list.items) {
    for (const n of item.normalized) {
      const d = editDistance(key, compactTitle(n), bestDistance - 1)
      if (d < bestDistance) {
        bestDistance = d
        best = item
      }
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Crowd
// ---------------------------------------------------------------------------

/** part / whole as a percentage with one decimal, clamped to 0–100; null when whole is 0. */
export function percent(part: number, whole: number): number | null {
  if (!(whole > 0)) return null
  const value = Math.round((part / whole) * 1000) / 10
  return Math.min(100, Math.max(0, value))
}
