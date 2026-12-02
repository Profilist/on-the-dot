/**
 * POST /functions/v1/reveal: your hits with each one's crowd share, and the
 * crowd's scores, for a finished session only. The rest of the list stays on
 * the server: the puzzle is live for other players until the day ends.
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

      const hitRanks = new Set(row.guesses.filter((g) => g.outcome === 'hit' && g.rank !== null).map((g) => g.rank))
      const foundByRank = Array.from({ length: 100 }, () => 0)
      for (const item of snapshot.list.items) {
        foundByRank[item.rank - 1] += percent(tallies.get(item.id) ?? 0, stats.players) ?? 0
      }
      return {
        foundByRank,
        items: snapshot.list.items.filter((item) => hitRanks.has(item.rank)).map((item) => ({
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
