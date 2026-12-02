/**
 * POST /functions/v1/today: today's puzzle (never its category) and, if this
 * player already pressed Start, their session (resume or results).
 */
import type { TodayRequest, TodayResponse } from '../_shared/contracts.ts'
import { clockConfig } from '../_shared/config.ts'
import { activeSnapshotId, findSession, loadSnapshot, loadTodaysPuzzle, serviceClient } from '../_shared/db.ts'
import { anonIdField, endpoint } from '../_shared/http.ts'
import { settleSession, toSessionState } from '../_shared/session.ts'

Deno.serve(
  endpoint<TodayRequest, TodayResponse>(
    'today',
    (body) => ({ anonId: anonIdField(body) }),
    async ({ anonId }) => {
      const db = serviceClient()
      const clock = clockConfig()
      const puzzle = await loadTodaysPuzzle(db)
      const existing = await findSession(db, anonId, puzzle.puzzleNo)
      const now = new Date()

      let session: TodayResponse['session'] = null
      if (existing) {
        const snapshot = await loadSnapshot(db, activeSnapshotId(puzzle))
        const row = await settleSession(db, existing, snapshot, clock, now)
        session = toSessionState(row, puzzle, snapshot, clock, now)
      }

      return {
        puzzle: { puzzleNo: puzzle.puzzleNo, puzzleDate: puzzle.puzzleDate, endsAt: puzzle.endsAt },
        session,
        serverNow: now.toISOString(),
      }
    },
  ),
)
