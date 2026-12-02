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
 * How warm a guess is: ink when it is far from #100, red once it is on the dot.
 * Like a hot/cold map, but the distance is rank, not miles.
 */
export function heatColor(rank: number): string {
  if (rank >= ON_THE_DOT) return 'var(--color-dot)'
  const t = Math.max(0, (rank - 1) / (ON_THE_DOT - 1))
  const red = Math.round(Math.pow(t, 1.6) * 78)
  return `color-mix(in oklab, var(--color-dot) ${red}%, var(--color-ink))`
}
