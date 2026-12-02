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

/** Flat colours per tier: `fill` for the cell, `mark` for the dot or chip. */
export const TIER_COLORS: Record<Tier, { fill: string; mark: string }> = {
  off: { fill: 'transparent', mark: 'var(--color-ink)' },
  famous: { fill: 'var(--color-famous)', mark: 'var(--color-famous-mark)' },
  cool: { fill: 'var(--color-cool)', mark: 'var(--color-cool-mark)' },
  warm: { fill: 'var(--color-warm)', mark: 'var(--color-warm-mark)' },
  hot: { fill: 'var(--color-hot)', mark: 'var(--color-hot-mark)' },
  near: { fill: 'var(--color-near)', mark: 'var(--color-dot)' },
  bullseye: { fill: 'var(--color-dot)', mark: 'var(--color-dot)' },
}

export function tierColors(guess: Pick<Guess, 'isInTop100' | 'rank'>) {
  return TIER_COLORS[tierFor(guess)]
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
      return { label: 'off the board', line: 'not in the top 100', tier }
    case 'bullseye':
      return { label: 'dead on', line: 'the exact dot', tier }
    case 'near':
      return { label: 'on the dot', line: `${away} away`, tier }
    case 'hot':
      return { label: 'hot', line: `${away} away`, tier }
    case 'warm':
      return { label: 'warm', line: 'go more obscure', tier }
    case 'cool':
      return { label: 'cool', line: 'think deeper cuts', tier }
    default:
      return { label: 'too famous', line: 'everyone knows that one', tier }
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
