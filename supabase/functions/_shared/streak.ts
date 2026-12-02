/**
 * Streaks: consecutive puzzle numbers a player has finished.
 *
 * Not in the API contract yet (docs/daily-mode.md, track C). This is the
 * helper to call once it is; nothing returns it today. Pure, so vitest can
 * import it; the query that feeds it is loadPlayedPuzzleNos in db.ts.
 */

export interface Streak {
  /**
   * Consecutive puzzles ending at the latest one played, if that is the current
   * puzzle or the one before (so the streak is still alive today). 0 otherwise.
   */
  current: number
  /** The longest run of consecutive puzzle numbers ever played. */
  best: number
}

export function computeStreak(playedPuzzleNos: readonly number[], currentPuzzleNo: number): Streak {
  const played = [...new Set(playedPuzzleNos)].filter((n) => n <= currentPuzzleNo).sort((a, b) => a - b)
  let best = 0
  let run = 0
  for (let i = 0; i < played.length; i++) {
    run = i > 0 && played[i] === played[i - 1] + 1 ? run + 1 : 1
    best = Math.max(best, run)
  }
  const last = played.at(-1)
  const alive = last !== undefined && last >= currentPuzzleNo - 1
  return { current: alive ? run : 0, best }
}
