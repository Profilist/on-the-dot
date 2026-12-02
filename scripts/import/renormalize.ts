/**
 * Recomputes every `normalized` column (item_aliases, candidates, miss_log)
 * with the current normalizeTitle. Run it whenever matcher.ts changes how
 * titles are normalized.
 *
 * A new normalizeTitle can make two spellings collapse into one. Within one
 * item that is harmless (the duplicate row is dropped). Across two items, or a
 * candidate and an item, in the same snapshot it would make a list ambiguous,
 * so the whole run is rolled back and the clashes are listed.
 */
import { compactTitle, normalizeTitle } from '../../supabase/functions/_shared/matcher.ts'
import type { Db } from './db.ts'
import { inTransaction } from './db.ts'

export interface RenormalizeOptions {
  dryRun?: boolean
}

export interface RenormalizeResult {
  aliasesChanged: number
  aliasesDropped: number
  candidatesChanged: number
  candidatesDropped: number
  missLogChanged: number
  snapshotsTouched: number
  problems: string[]
  dryRun: boolean
}

interface AliasRow {
  item_id: string
  snapshot_id: string
  alias: string
  normalized: string
  title: string
}
interface CandidateRow {
  snapshot_id: string
  name: string
  normalized: string
  metric_value: string | null
}

class DryRun extends Error {}

export async function renormalize(db: Db, options: RenormalizeOptions = {}): Promise<RenormalizeResult> {
  const result: RenormalizeResult = {
    aliasesChanged: 0,
    aliasesDropped: 0,
    candidatesChanged: 0,
    candidatesDropped: 0,
    missLogChanged: 0,
    snapshotsTouched: 0,
    problems: [],
    dryRun: options.dryRun === true,
  }

  try {
    await inTransaction(db, async () => {
      // Block concurrent imports and game writes to these tables for the run.
      await db.query('lock table item_aliases, candidates, miss_log in share row exclusive mode')

      const aliases = (
        await db.query<AliasRow>(
          `select a.item_id, a.snapshot_id, a.alias, a.normalized, i.title
           from item_aliases a join items i on i.id = a.item_id
           order by a.snapshot_id, a.item_id, (a.alias = i.title) desc, a.alias`,
        )
      ).rows
      const candidates = (
        await db.query<CandidateRow>(
          'select snapshot_id, name, normalized, metric_value from candidates order by snapshot_id, ctid',
        )
      ).rows

      const touched = new Set<string>()
      const newAliases: AliasRow[] = []
      const owner = new Map<string, string>() // snapshot|compact spelling -> item_id
      const titleOf = new Map<string, string>() // item_id -> title
      for (const row of aliases) {
        titleOf.set(row.item_id, row.title)
        const normalized = normalizeTitle(row.alias)
        if (normalized !== row.normalized) {
          result.aliasesChanged++
          touched.add(row.snapshot_id)
        }
        if (normalized === '') {
          result.problems.push(`snapshot ${row.snapshot_id}: alias "${row.alias}" now normalizes to an empty string`)
          continue
        }
        const key = `${row.snapshot_id}|${compactTitle(normalized)}` // spaces never matter to the matcher
        const other = owner.get(key)
        if (other === row.item_id) {
          result.aliasesDropped++
          touched.add(row.snapshot_id)
          continue
        }
        if (other !== undefined) {
          result.problems.push(
            `snapshot ${row.snapshot_id}: "${row.alias}" (item ${row.item_id}, "${row.title}") now normalizes to ` +
              `"${normalized}", which is already a spelling of item ${other} ("${titleOf.get(other)}")`,
          )
          continue
        }
        owner.set(key, row.item_id)
        newAliases.push({ ...row, normalized })
      }

      const newCandidates: CandidateRow[] = []
      const seenCandidate = new Set<string>()
      for (const row of candidates) {
        const normalized = normalizeTitle(row.name)
        if (normalized !== row.normalized) {
          result.candidatesChanged++
          touched.add(row.snapshot_id)
        }
        const key = `${row.snapshot_id}|${compactTitle(normalized)}` // spaces never matter to the matcher
        if (normalized === '') {
          result.problems.push(`snapshot ${row.snapshot_id}: candidate "${row.name}" now normalizes to an empty string`)
          continue
        }
        if (owner.has(key)) {
          result.problems.push(
            `snapshot ${row.snapshot_id}: candidate "${row.name}" now normalizes to "${normalized}", ` +
              `a spelling of item ${owner.get(key)} ("${titleOf.get(owner.get(key)!)}")`,
          )
          continue
        }
        if (seenCandidate.has(key)) {
          result.candidatesDropped++
          touched.add(row.snapshot_id)
          continue
        }
        seenCandidate.add(key)
        newCandidates.push({ ...row, normalized })
      }

      if (result.problems.length > 0) throw new Error('renormalize found clashes; nothing was changed')

      // Rewrite only the snapshots that changed. Delete-then-insert avoids
      // transient unique violations when two spellings swap normalized forms.
      const changed = [...touched]
      result.snapshotsTouched = changed.length
      if (changed.length > 0) {
        const a = newAliases.filter((r) => touched.has(r.snapshot_id))
        await db.query('delete from item_aliases where snapshot_id = any($1::bigint[])', [changed])
        await db.query(
          `insert into item_aliases (item_id, snapshot_id, alias, normalized)
           select * from unnest($1::bigint[], $2::bigint[], $3::text[], $4::text[])`,
          [a.map((r) => r.item_id), a.map((r) => r.snapshot_id), a.map((r) => r.alias), a.map((r) => r.normalized)],
        )
        const c = newCandidates.filter((r) => touched.has(r.snapshot_id))
        await db.query('delete from candidates where snapshot_id = any($1::bigint[])', [changed])
        await db.query(
          `insert into candidates (snapshot_id, name, normalized, metric_value)
           select * from unnest($1::bigint[], $2::text[], $3::text[], $4::numeric[])`,
          [c.map((r) => r.snapshot_id), c.map((r) => r.name), c.map((r) => r.normalized), c.map((r) => r.metric_value)],
        )
      }

      // The miss log is for alias review; just recompute it.
      const misses = (await db.query<{ id: string; raw: string; normalized: string }>(
        'select id, raw, normalized from miss_log',
      )).rows.filter((r) => normalizeTitle(r.raw) !== r.normalized)
      result.missLogChanged = misses.length
      if (misses.length > 0) {
        await db.query(
          `update miss_log m set normalized = t.normalized
           from unnest($1::bigint[], $2::text[]) as t(id, normalized) where m.id = t.id`,
          [misses.map((r) => r.id), misses.map((r) => normalizeTitle(r.raw))],
        )
      }

      if (options.dryRun) throw new DryRun()
    })
  } catch (error) {
    if (!(error instanceof DryRun) && result.problems.length === 0) throw error
  }
  return result
}
