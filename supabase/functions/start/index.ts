/**
 * POST /functions/v1/start: reveal the category and start the first clock.
 * Idempotent per (player, puzzle): a second call returns the same session.
 */
import type { StartRequest, StartResponse } from '../_shared/contracts.ts'
import { clockConfig, timerExperiment } from '../_shared/config.ts'
import {
  activeSnapshotId,
  createOrFindSession,
  loadSnapshot,
  loadTodaysPuzzle,
  serviceClient,
} from '../_shared/db.ts'
import { anonIdField, ApiFailure, endpoint, positiveIntField } from '../_shared/http.ts'
import { settleSession, toSessionState } from '../_shared/session.ts'
import { assignVariant } from '../_shared/variant.ts'

Deno.serve(
  endpoint<StartRequest, StartResponse>(
    'start',
    (body) => ({ anonId: anonIdField(body), puzzleNo: positiveIntField(body, 'puzzleNo') }),
    async ({ anonId, puzzleNo }) => {
      const db = serviceClient()
      const clock = clockConfig()
      const puzzle = await loadTodaysPuzzle(db)
      if (puzzleNo !== puzzle.puzzleNo) {
        throw new ApiFailure('puzzle_not_live', `Puzzle #${puzzleNo} is not today's puzzle (#${puzzle.puzzleNo}).`)
      }
      // Load the list before creating the session, so a broken snapshot never
      // leaves a player with a running clock and nothing to play.
      const snapshot = await loadSnapshot(db, activeSnapshotId(puzzle))

      const now = new Date()
      const { session, created } = await createOrFindSession(db, {
        userId: anonId,
        puzzleNo: puzzle.puzzleNo,
        variant: assignVariant(anonId, timerExperiment()),
        now,
      })
      const row = created ? session : await settleSession(db, session, snapshot, clock, now)
      return { session: toSessionState(row, puzzle, snapshot, clock, now) }
    },
  ),
)
