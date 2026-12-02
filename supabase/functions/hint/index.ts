/**
 * POST /functions/v1/hint: show the anchor clue. Records the hint as used while
 * the game is being played, then returns the session, which now carries the
 * clue. Idempotent, and the clock keeps running as it was.
 */
import type { HintRequest, HintResponse } from '../_shared/contracts.ts'
import { clockConfig } from '../_shared/config.ts'
import { activeSnapshotId, loadOwnedSession, loadPuzzle, loadSnapshot, markHintUsed, serviceClient } from '../_shared/db.ts'
import { anonIdField, endpoint, sessionIdField } from '../_shared/http.ts'
import { settleSession, toSessionState } from '../_shared/session.ts'

Deno.serve(
  endpoint<HintRequest, HintResponse>(
    'hint',
    (body) => ({ anonId: anonIdField(body), sessionId: sessionIdField(body) }),
    async ({ anonId, sessionId }) => {
      const db = serviceClient()
      const clock = clockConfig()
      const loaded = await loadOwnedSession(db, sessionId, anonId)
      const puzzle = await loadPuzzle(db, loaded.puzzle_no)
      if (!puzzle) throw new Error(`puzzle ${loaded.puzzle_no} vanished`)
      const snapshot = await loadSnapshot(db, activeSnapshotId(puzzle))
      const now = new Date()

      // Timeouts that fell due come first: a game that has already run out
      // finishes rather than counting a hint it could no longer use.
      const settled = await settleSession(db, loaded, snapshot, clock, now)
      const row = await markHintUsed(db, settled, now)
      return { session: toSessionState(row, puzzle, snapshot, clock, now) }
    },
  ),
)
