/**
 * Puts a snapshot on the calendar as the next daily puzzle.
 *
 * Puzzle numbers are consecutive and so are dates: puzzle N+1 is the day
 * after puzzle N. That keeps streaks (consecutive puzzle numbers) meaning
 * consecutive days, and leaves no day without a puzzle.
 */
import type { Db } from './db.ts'
import { inTransaction, resolveSnapshotId } from './db.ts'
import { MIN_CANDIDATES } from './prepare.ts'

export interface ScheduleOptions {
  /** YYYY-MM-DD, the New York date the puzzle day ends on. */
  date: string
  /** Snapshot id, or a category slug meaning its newest snapshot. */
  snapshot: string
  backup?: string
  /** Overrides the snapshot's own anchor clue. */
  clue?: string
  /** Schedule a snapshot whose status is not 'approved'. */
  allowDraft?: boolean
  /** Schedule a snapshot with fewer than MIN_CANDIDATES off-list candidates (legacy lists). */
  allowFewCandidates?: boolean
}

export interface ScheduleResult {
  puzzleNo: number
  puzzleDate: string
  snapshotId: number
  backupSnapshotId: number | null
  anchorClue: string | null
  endsAt: string
}

interface SnapshotFacts {
  id: string
  slug: string
  status: string
  anchor_clue: string | null
  metric_format: string
  candidates: number
  items: number
}

async function snapshotFacts(db: Db, id: number): Promise<SnapshotFacts> {
  const { rows } = await db.query<SnapshotFacts>(
    `select s.id, c.slug, s.status, s.anchor_clue, c.metric_format,
       (select count(*)::int from candidates x where x.snapshot_id = s.id) as candidates,
       (select count(*)::int from items i where i.snapshot_id = s.id) as items
     from snapshots s join categories c on c.id = s.category_id where s.id = $1`,
    [id],
  )
  return rows[0]
}

/** Reasons this snapshot may not go live. Empty when it is fine. */
function blockers(s: SnapshotFacts, role: string, options: ScheduleOptions): string[] {
  const out: string[] = []
  if (s.items === 0) out.push(`${role} snapshot ${s.id} has no items`)
  if (s.status === 'rejected') out.push(`${role} snapshot ${s.id} (${s.slug}) was rejected`)
  else if (s.status !== 'approved' && !options.allowDraft) {
    out.push(`${role} snapshot ${s.id} (${s.slug}) is '${s.status}', not 'approved' (pass --allow-draft to schedule it anyway)`)
  }
  if (s.candidates < MIN_CANDIDATES && !options.allowFewCandidates) {
    out.push(
      `${role} snapshot ${s.id} (${s.slug}) has ${s.candidates} off-list candidates; ` +
        `with fewer than ${MIN_CANDIDATES} near-miss guesses can be corrected into list entries (pass --allow-few-candidates to override)`,
    )
  }
  return out
}

function clueBlocker(clue: string | null, s: SnapshotFacts, role: string): string | null {
  if (clue !== null && clue.trim().toUpperCase().startsWith('TODO')) {
    return `${role} snapshot ${s.id} (${s.slug}) has a placeholder anchor clue ("${clue}"); pass --clue`
  }
  if (clue === null && s.metric_format === 'none') {
    return `${role} snapshot ${s.id} (${s.slug}) has no number to build a clue from and no anchor clue; pass --clue`
  }
  return null
}

export async function schedulePuzzle(db: Db, options: ScheduleOptions): Promise<ScheduleResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.date)) throw new Error(`--date must be YYYY-MM-DD, got "${options.date}"`)

  return inTransaction(db, async () => {
    // Serialize schedulers so two runs cannot take the same puzzle number.
    await db.query('lock table daily_puzzles in exclusive mode')

    const snapshotId = await resolveSnapshotId(db, options.snapshot)
    const backupId = options.backup ? await resolveSnapshotId(db, options.backup) : null
    if (backupId === snapshotId) throw new Error('the backup snapshot must differ from the main one')

    const main = await snapshotFacts(db, snapshotId)
    const problems = blockers(main, 'main', options)
    const clue = options.clue ?? main.anchor_clue
    const mainClue = clueBlocker(clue, main, 'main')
    if (mainClue) problems.push(mainClue)
    if (backupId !== null) {
      const backup = await snapshotFacts(db, backupId)
      problems.push(...blockers(backup, 'backup', options))
      // A backup swapped in uses its own clue, so check that too.
      const backupClue = clueBlocker(backup.anchor_clue, backup, 'backup')
      if (backupClue) problems.push(backupClue)
    }

    const { rows: dateRows } = await db.query<{ today: string; taken: number | null; last_no: number | null; next_date: string | null }>(
      `select puzzle_date_for(now())::text as today,
         (select puzzle_no from daily_puzzles where puzzle_date = $1::date) as taken,
         (select max(puzzle_no) from daily_puzzles) as last_no,
         (select (max(puzzle_date) + 1)::text from daily_puzzles) as next_date`,
      [options.date],
    )
    const { today, taken, last_no, next_date } = dateRows[0]
    if (taken !== null) problems.push(`${options.date} already has puzzle #${taken}`)
    else if (next_date !== null && options.date !== next_date) {
      problems.push(`puzzles run on consecutive days: the next date to schedule is ${next_date}, not ${options.date}`)
    } else if (options.date < today) {
      problems.push(`${options.date} is in the past (today's puzzle date in New York is ${today})`)
    }

    if (problems.length > 0) throw new Error(`cannot schedule:\n  - ${problems.join('\n  - ')}`)

    const puzzleNo = (last_no ?? 0) + 1
    const { rows } = await db.query<{ ends_at: Date }>(
      `insert into daily_puzzles (puzzle_no, puzzle_date, snapshot_id, backup_snapshot_id, anchor_clue)
       values ($1, $2, $3, $4, $5) returning puzzle_ends_at(puzzle_date) as ends_at`,
      [puzzleNo, options.date, snapshotId, backupId, clue],
    )
    return {
      puzzleNo,
      puzzleDate: options.date,
      snapshotId,
      backupSnapshotId: backupId,
      anchorClue: clue,
      endsAt: rows[0].ends_at.toISOString(),
    }
  })
}
