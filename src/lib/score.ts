import { MAX_GUESSES, type GuessResult } from '../../supabase/functions/_shared/contracts.ts'
import { TERMS } from './terms'

export { MAX_GUESSES }

// The best possible game is #100, #99, #98 and #97.
export const MAX_SCORE = 100 + 99 + 98 + 97

// 90 and above is on the dot.
export const ON_THE_DOT = 90

type Judged = Pick<GuessResult, 'outcome' | 'rank'>

/** The rank a guess hit, or null for a miss, a repeat or a timeout. */
export function hitRank(guess: Judged): number | null {
  return guess.outcome === 'hit' && guess.rank !== null ? guess.rank : null
}

export function isOnTheDot(rank: number | null | undefined): boolean {
  return rank != null && rank >= ON_THE_DOT
}

export type Tier = 'off' | 'famous' | 'cold' | 'warm' | 'hot' | 'near' | 'dotted'

/** Which band a guess falls in. The most famous answers are the furthest away. */
export function tierFor(guess: Judged): Tier {
  const r = hitRank(guess)
  if (r === null) return 'off'
  if (r === 100) return 'dotted'
  if (r >= ON_THE_DOT) return 'near'
  if (r >= 75) return 'hot'
  if (r >= 50) return 'warm'
  if (r >= 25) return 'cold'
  return 'famous'
}

/**
 * Closeness as one warm scale, the way a hot/cold map shades by distance:
 * pale yellow for the famous picks near #1, through amber and orange,
 * to the dot's red from #90 up. Flat colours, sampled per rank.
 */
const HEAT_STOPS: [number, string][] = [
  [1, 'var(--color-heat-1)'],
  [40, 'var(--color-heat-2)'],
  [70, 'var(--color-heat-3)'],
  [89, 'var(--color-heat-4)'],
]

export function heatColor(rank: number): string {
  if (rank >= ON_THE_DOT) return 'var(--color-dot)'
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    const [r1, c1] = HEAT_STOPS[i]
    if (rank <= r1) {
      const [r0, c0] = HEAT_STOPS[i - 1]
      const t = Math.round(((rank - r0) / (r1 - r0)) * 100)
      return `color-mix(in oklab, ${c1} ${t}%, ${c0})`
    }
  }
  return 'var(--color-heat-4)'
}

export interface Verdict {
  /** Short shout for the guess, e.g. "Hot". */
  label: string
  /** One line of colour commentary. */
  line: string
  tier: Tier
}

/**
 * What a guess earned, in the game's own words (lib/terms.ts). The twist: the
 * most famous answers are the coldest. Each line says what to do next.
 */
export function verdictFor(guess: Judged): Verdict {
  const tier = tierFor(guess)
  const away = 100 - (hitRank(guess) ?? 100)
  switch (tier) {
    case 'off':
      if (guess.outcome === 'timeout') return { label: "Time's up", line: '', tier }
      if (guess.outcome === 'duplicate') return { label: 'Already on the board', line: '', tier }
      return { label: TERMS.offTheBoard, line: 'Not in the top 100', tier }
    case 'dotted':
      return { label: `${TERMS.dotted}!`, line: 'Exactly #100', tier }
    case 'near':
      return { label: `${TERMS.onTheDot}!`, line: `${away} from the dot`, tier }
    case 'hot':
      return { label: 'Hot', line: `${away} from the dot`, tier }
    case 'warm':
      return { label: 'Warm', line: 'Go more obscure', tier }
    case 'cold':
      return { label: 'Cold', line: 'Still too safe', tier }
    default:
      return { label: TERMS.tooFamous, line: 'Everyone knows that one', tier }
  }
}

/**
 * The day's result in a word or two, for the results screen and the share
 * text. Dotting #100 is the moment worth sharing, so it leads whenever it
 * happened; otherwise it's the guess scale by the average rank of the four,
 * so the words mean one thing everywhere.
 */
export function scoreTitle(score: number, guesses: readonly Judged[] = []): string {
  if (score >= MAX_SCORE) return 'Perfect 394'
  if (guesses.some((g) => hitRank(g) === 100)) return `${TERMS.dotted}!`
  if (score >= 4 * ON_THE_DOT) return TERMS.onTheDot
  if (score >= 4 * 75) return 'Hot'
  if (score >= 4 * 50) return 'Warm'
  if (score >= 4 * 25) return 'Cold'
  if (score > 0) return TERMS.tooFamous
  return TERMS.offTheBoard
}

/** A hit few others found, by the share of today's finished players who also hit it. */
export function isRareFind(crowdPercent: number | null): boolean {
  return crowdPercent !== null && crowdPercent <= 5
}

/** Closest first: hits by rank, highest first, then misses in the order played. */
export function closestFirst<T extends Judged>(guesses: readonly T[]): Array<{ g: T; i: number }> {
  return guesses
    .map((g, i) => ({ g, i }))
    .sort((a, b) => (hitRank(b.g) ?? -1) - (hitRank(a.g) ?? -1) || a.i - b.i)
}
