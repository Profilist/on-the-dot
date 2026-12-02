/**
 * POST /functions/v1/reveal: the full list with each item's crowd share, and
 * the crowd's scores, for a finished session only.
 */
import type { RevealRequest, RevealResponse } from '../_shared/contracts.ts'
import { clockConfig } from '../_shared/config.ts'
import {
  activeSnapshotId,
  finishedHintUsers,
  loadCrowdStats,
  loadOwnedSession,
  loadPuzzle,
  loadSnapshot,
  loadTallies,
  serviceClient,
} from '../_shared/db.ts'
import { percent } from '../_shared/game.ts'
import { anonIdField, ApiFailure, endpoint, sessionIdField } from '../_shared/http.ts'
import { settleSession } from '../_shared/session.ts'

Deno.serve(
  endpoint<RevealRequest, RevealResponse>(
    'reveal',
    (body) => ({ anonId: anonIdField(body), sessionId: sessionIdField(body) }),
    async ({ anonId, sessionId }) => {
      const db = serviceClient()
      const clock = clockConfig()
      const loaded = await loadOwnedSession(db, sessionId, anonId)
      const puzzle = await loadPuzzle(db, loaded.puzzle_no)
      if (!puzzle) throw new Error(`puzzle ${loaded.puzzle_no} vanished`)
      const snapshot = await loadSnapshot(db, activeSnapshotId(puzzle))

      // A timed player who walked away may have run out of clock by now.
      const row = await settleSession(db, loaded, snapshot, clock, new Date())
      if (row.finished_at === null) {
        throw new ApiFailure('not_finished', 'The list is revealed when your game ends.')
      }

      const [tallies, stats, hintUsers] = await Promise.all([
        loadTallies(db, row.puzzle_no, row.variant),
        loadCrowdStats(db, row.puzzle_no, row.variant, row.score),
        finishedHintUsers(db, row.puzzle_no, row.variant),
      ])

      return {
        items: snapshot.list.items.map((item) => ({
          rank: item.rank,
          title: item.title,
          metricValue: item.metricValue,
          crowdPercent: percent(tallies.get(item.id) ?? 0, stats.players) ?? 0,
        })),
        crowd: {
          players: stats.players,
          scoreHistogram: stats.histogram,
          yourPercentile: percent(stats.atOrBelow, stats.players) ?? 0,
          hintPercent: percent(hintUsers, stats.players) ?? 0,
        },
      }
    },
  ),
)
