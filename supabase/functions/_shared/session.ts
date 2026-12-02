/**
 * Session plumbing shared by today, start, guess and reveal: turning a row
 * into the contract's SessionState, and recording timeouts that fell due
 * while nobody was asking.
 */
import type { SessionState } from './contracts.ts'
import { resolveAnchorClue } from './anchor.ts'
import { commitGuesses, loadOwnedSession, type Db, type MissLogRow, type PuzzleRow, type SessionRow, type Snapshot } from './db.ts'
import { guessDeadline, hitItems, isFinished, settleTimeouts, type ClockConfig, type PlayState } from './game.ts'

export function playStateOf(row: SessionRow): PlayState {
  return {
    variant: row.variant,
    guesses: row.guesses ?? [],
    score: row.score,
    clockStartedAt: row.finished_at || !row.current_guess_started_at ? null : new Date(row.current_guess_started_at),
  }
}

export function toSessionState(
  row: SessionRow,
  puzzle: PuzzleRow,
  snapshot: Snapshot,
  clock: ClockConfig,
  now: Date,
): SessionState {
  const state = playStateOf(row)
  const finished = row.finished_at !== null || isFinished(state)
  const hintUsed = row.hint_used_at !== null
  return {
    sessionId: row.id,
    puzzle: { puzzleNo: puzzle.puzzleNo, puzzleDate: puzzle.puzzleDate, endsAt: puzzle.endsAt },
    variant: row.variant,
    category: snapshot.category,
    // Sent only once asked for (POST /hint), so every use of it is recorded.
    anchorClue: hintUsed || finished
      ? resolveAnchorClue({
          puzzleClue: puzzle.anchorClue,
          snapshotClue: snapshot.anchorClue,
          items: snapshot.list.items,
          metricLabel: snapshot.category.metricLabel,
          metricFormat: snapshot.category.metricFormat,
        })
      : null,
    hintUsed,
    suggestionPool: snapshot.suggestionPool,
    guesses: state.guesses,
    status: finished ? 'finished' : 'playing',
    score: row.score,
    guessDeadline: finished ? null : (guessDeadline(state, clock)?.toISOString() ?? null),
    serverNow: now.toISOString(),
  }
}

/**
 * Writes `next` over `row` with the conditional commit. Returns the updated
 * row, or null if a concurrent request changed the session first.
 */
export async function persistPlay(
  db: Db,
  row: SessionRow,
  next: PlayState,
  snapshot: Snapshot,
  now: Date,
  misses: MissLogRow[] = [],
): Promise<SessionRow | null> {
  const finished = isFinished(next)
  const finishedAt = finished ? now : null
  const ok = await commitGuesses(db, {
    sessionId: row.id,
    expectedCount: (row.guesses ?? []).length,
    guesses: next.guesses,
    score: next.score,
    clock: next.clockStartedAt,
    finishedAt,
    // Tallies count finished players, like the crowd percentages divide by.
    tallyItemIds: finished ? hitItems(next.guesses, snapshot.list).map((i) => i.id) : [],
    misses,
  })
  if (!ok) return null
  return {
    ...row,
    guesses: next.guesses,
    score: next.score,
    current_guess_started_at: next.clockStartedAt?.toISOString() ?? null,
    finished_at: finishedAt?.toISOString() ?? null,
  }
}

/**
 * Records any timeouts that are due (a player who reloaded or walked away)
 * and returns the up-to-date row.
 */
export async function settleSession(
  db: Db,
  row: SessionRow,
  snapshot: Snapshot,
  clock: ClockConfig,
  now: Date,
): Promise<SessionRow> {
  const { state, added } = settleTimeouts(playStateOf(row), now, clock)
  if (added.length === 0) return row
  const updated = await persistPlay(db, row, state, snapshot, now)
  // Someone else moved the session on; theirs is the truth.
  return updated ?? (await loadOwnedSession(db, row.id, row.user_id))
}
