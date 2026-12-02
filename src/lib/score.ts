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

/**
 * Heat by rank, like a hot/cold map where the distance is rank, not miles.
 * An unlit grey for the obvious picks near #1, warming through yellow and
 * orange to the dot's red from #90 up.
 */
const HEAT_STOPS: [number, string][] = [
  [1, 'var(--color-cold)'],
  [40, 'var(--color-warm)'],
  [72, 'var(--color-hot)'],
  [ON_THE_DOT, 'var(--color-dot)'],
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
  return 'var(--color-dot)'
}

export interface Verdict {
  /** Short shout for the guess, e.g. "hot". */
  label: string
  /** One line of colour commentary. */
  line: string
  tone: 'off' | 'cold' | 'cool' | 'warm' | 'hot' | 'dot' | 'bullseye'
}

/** What a guess earned. The twist: the most famous answers are the coldest. */
export function verdictFor(guess: Guess): Verdict {
  if (!guess.isInTop100 || !guess.rank) {
    return { label: 'off the board', line: 'not in the top 100', tone: 'off' }
  }
  const r = guess.rank
  if (r === 100) return { label: 'dead on', line: 'the exact dot. perfect.', tone: 'bullseye' }
  if (r >= ON_THE_DOT) return { label: 'on the dot', line: `${100 - r} away from #100`, tone: 'dot' }
  if (r >= 75) return { label: 'hot', line: `${100 - r} away from #100`, tone: 'hot' }
  if (r >= 50) return { label: 'warm', line: 'go more obscure', tone: 'warm' }
  if (r >= 25) return { label: 'cool', line: 'think deeper cuts', tone: 'cool' }
  return { label: 'too famous', line: 'everyone knows that one', tone: 'cold' }
}

export interface Rarity {
  label: string
  /** 0 = most common, 3 = rarest */
  level: 0 | 1 | 2 | 3
}

/** How unusual the pick was among everyone who has played the category. */
export function rarityFor(guessCount: number): Rarity {
  const others = Math.max(0, guessCount - 1)
  if (others === 0) return { label: 'first ever', level: 3 }
  if (others < 10) return { label: 'rare find', level: 2 }
  if (others < 100) return { label: 'uncommon', level: 1 }
  return { label: 'popular pick', level: 0 }
}

/** The best (highest) rank so far, if any guess hit. */
export function bestRank(guesses: Guess[]): number | undefined {
  const ranks = guesses.filter(g => g.isInTop100 && g.rank).map(g => g.rank!)
  return ranks.length ? Math.max(...ranks) : undefined
}
