import type { Guess } from '../types/game'

export const MAX_GUESSES = 4

// The best possible game is #100, #99, #98 and #97.
export const MAX_SCORE = 100 + 99 + 98 + 97

// 90 and above is on the dot.
export const ON_THE_DOT = 90

export function calculateScore(guesses: Guess[]): number {
  return guesses.reduce((total, guess) => {
    if (!guess.isInTop100 || !guess.rank) return total
    return total + guess.rank
  }, 0)
}

export function isOnTheDot(rank?: number): boolean {
  return rank !== undefined && rank >= ON_THE_DOT
}

export type Tier = 'off' | 'famous' | 'cool' | 'warm' | 'hot' | 'near' | 'bullseye'

/** Which band a guess falls in. The most famous answers are the furthest away. */
export function tierFor(guess: Pick<Guess, 'isInTop100' | 'rank'>): Tier {
  if (!guess.isInTop100 || !guess.rank) return 'off'
  const r = guess.rank
  if (r === 100) return 'bullseye'
  if (r >= ON_THE_DOT) return 'near'
  if (r >= 75) return 'hot'
  if (r >= 50) return 'warm'
  if (r >= 25) return 'cool'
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
  /** Short shout for the guess, e.g. "hot". */
  label: string
  /** One line of colour commentary. */
  line: string
  tier: Tier
}

/** What a guess earned. The twist: the most famous answers are the coldest. */
export function verdictFor(guess: Guess): Verdict {
  const tier = tierFor(guess)
  const away = guess.rank ? 100 - guess.rank : 0
  switch (tier) {
    case 'off':
      return { label: 'Not in the top 100', line: '', tier }
    case 'bullseye':
      return { label: 'Dead on!', line: 'The exact dot', tier }
    case 'near':
      return { label: 'On the dot!', line: `${away} away`, tier }
    case 'hot':
      return { label: 'Hot', line: `${away} away`, tier }
    case 'warm':
      return { label: 'Warm', line: 'Go more obscure', tier }
    case 'cool':
      return { label: 'Cool', line: 'Think deeper cuts', tier }
    default:
      return { label: 'Too famous', line: 'Everyone knows that one', tier }
  }
}

export interface Rarity {
  label: string
  /** 0 = most common, 3 = rarest */
  level: 0 | 1 | 2 | 3
}

/** How unusual the pick was among everyone who has played the category. */
export function rarityFor(guessCount: number): Rarity {
  const others = Math.max(0, guessCount - 1)
  if (others === 0) return { label: 'First ever', level: 3 }
  if (others < 10) return { label: 'Rare find', level: 2 }
  if (others < 100) return { label: 'Uncommon', level: 1 }
  return { label: 'Popular pick', level: 0 }
}

/** The best (highest) rank so far, if any guess hit. */
export function bestRank(guesses: Guess[]): number | undefined {
  const ranks = guesses.filter(g => g.isInTop100 && g.rank).map(g => g.rank!)
  return ranks.length ? Math.max(...ranks) : undefined
}
