/**
 * POST /functions/v1/guess: judge one guess against the hidden list.
 *
 * The clock is the server's: a guess arriving more than GUESS_SECONDS +
 * GUESS_GRACE_SECONDS after its clock started is a timeout whatever was typed,
 * and '' is a timeout. Concurrent submits are serialised by the conditional
 * commit; the loser gets the winner's result instead of a second guess.
 */
import type { GuessRequest, GuessResponse, GuessResult } from '../_shared/contracts.ts'
import { clockConfig } from '../_shared/config.ts'
import {
  finishedPlayers,
  loadOwnedSession,
  loadPuzzle,
  loadSnapshot,
  loadTallies,
  activeSnapshotId,
  serviceClient,
  type MissLogRow,
} from '../_shared/db.ts'
import {
  hitItems,
  isFinished,
  judgeGuess,
  judgementToResult,
  nearestItem,
  percent,
  recordGuess,
  settleTimeouts,
} from '../_shared/game.ts'
import { anonIdField, ApiFailure, endpoint, sessionIdField, stringField } from '../_shared/http.ts'
import { normalizeTitle } from '../_shared/matcher.ts'
import { persistPlay, playStateOf, toSessionState } from '../_shared/session.ts'

const MAX_GUESS_LENGTH = 200

Deno.serve(
  endpoint<GuessRequest, GuessResponse>(
    'guess',
    (body) => ({
      anonId: anonIdField(body),
      sessionId: sessionIdField(body),
      text: stringField(body, 'text', { allowEmpty: true, max: MAX_GUESS_LENGTH }),
    }),
    async ({ anonId, sessionId, text }) => {
      const db = serviceClient()
      const clock = clockConfig()
      const row = await loadOwnedSession(db, sessionId, anonId)
      const puzzle = await loadPuzzle(db, row.puzzle_no)
      if (!puzzle) throw new Error(`puzzle ${row.puzzle_no} vanished`)
      const snapshot = await loadSnapshot(db, activeSnapshotId(puzzle))
      const now = new Date()

      // Timeouts that fell due first. If any did, this guess arrived after its
      // clock ran out: it is the (last) timeout, whatever was typed, and is not
      // carried over to a clock the player never saw start.
      const settled = settleTimeouts(playStateOf(row), now, clock)
      let state = settled.state
      let result: GuessResult
      const misses: MissLogRow[] = []

      if (settled.added.length > 0) {
        result = settled.added[settled.added.length - 1]
      } else {
        if (row.finished_at !== null || isFinished(state)) {
          throw new ApiFailure('session_finished', 'This game is over: all four guesses are in.')
        }
        const index = state.guesses.length
        const clockStart = state.clockStartedAt ?? new Date(row.started_at)
        const elapsedMs = now.getTime() - clockStart.getTime()
        const judgement = judgeGuess(text, snapshot.list, hitItems(state.guesses, snapshot.list))

        let crowdPercent: number | null = null
        if (judgement.outcome === 'hit') {
          const [players, tallies] = await Promise.all([
            finishedPlayers(db, row.puzzle_no, row.variant),
            loadTallies(db, row.puzzle_no, row.variant, judgement.item.id),
          ])
          crowdPercent = percent(tallies.get(judgement.item.id) ?? 0, players)
        } else if (judgement.outcome === 'miss' && !judgement.offList) {
          // Off-list candidates are known names, not alias gaps; log the rest.
          misses.push({
            raw: text.trim(),
            normalized: normalizeTitle(text),
            nearest_item_id: nearestItem(text, snapshot.list)?.id ?? null,
          })
        }

        result = judgementToResult(judgement, text.trim(), index, elapsedMs, crowdPercent)
        state = recordGuess(state, result, now)
      }

      const updated = await persistPlay(db, row, state, snapshot, now, misses)
      if (updated) {
        return { result, session: toSessionState(updated, puzzle, snapshot, clock, now) }
      }

      // A concurrent request (a double submit) committed first. Answer with
      // what it recorded rather than spending another guess.
      const fresh = await loadOwnedSession(db, sessionId, anonId)
      const last = fresh.guesses[fresh.guesses.length - 1]
      if (!last) throw new Error('commit lost but the session has no guesses')
      return { result: last, session: toSessionState(fresh, puzzle, snapshot, clock, now) }
    },
  ),
)
