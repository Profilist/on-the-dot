import type { Db } from './db.ts'
import { inTransaction } from './db.ts'
import type { PreparedSnapshot } from './prepare.ts'

export interface ImportOptions {
  /**
   * Replace an existing snapshot of the same category and asOf (only if no
   * puzzle uses it yet). Without this a re-import is an error.
   */
  replace?: boolean
}

export interface ImportResult {
  categoryId: number
  snapshotId: number
  items: number
  aliases: number
  candidates: number
  replacedSnapshotId: number | null
}

/** Writes category, snapshot, items, aliases and candidates in one transaction. */
export async function importSnapshot(
  db: Db,
  snap: PreparedSnapshot,
  options: ImportOptions = {},
): Promise<ImportResult> {
  return inTransaction(db, async () => {
    const c = snap.category
    const category = await db.query(
      `insert into categories (slug, display_name, family, metric_label, metric_format, difficulty, source_note, item_noun)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (slug) do update set
         display_name = excluded.display_name,
         family = excluded.family,
         metric_label = excluded.metric_label,
         metric_format = excluded.metric_format,
         difficulty = excluded.difficulty,
         source_note = excluded.source_note,
         item_noun = excluded.item_noun
       returning id`,
      [c.slug, c.displayName, c.family, c.metricLabel, c.metricFormat, c.difficulty, c.sourceNote, c.itemNoun],
    )
    const categoryId = Number(category.rows[0].id)

    let replacedSnapshotId: number | null = null
    const existing = await db.query(
      `select s.id, exists (
         select 1 from daily_puzzles p where p.snapshot_id = s.id or p.backup_snapshot_id = s.id
       ) as scheduled
       from snapshots s where s.category_id = $1 and s.as_of = $2 for update`,
      [categoryId, snap.asOf],
    )
    if (existing.rows.length > 0) {
      const { id, scheduled } = existing.rows[0]
      if (!options.replace) {
        throw new Error(
          `category "${c.slug}" already has snapshot ${id} as of ${snap.asOf}; pass --replace to overwrite it`,
        )
      }
      if (scheduled) {
        throw new Error(`snapshot ${id} is used by a scheduled puzzle and cannot be replaced`)
      }
      await db.query('delete from snapshots where id = $1', [id]) // items, aliases, candidates cascade
      replacedSnapshotId = Number(id)
    }

    const snapshot = await db.query(
      `insert into snapshots (category_id, as_of, source_urls, status, review_notes, anchor_clue)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [categoryId, snap.asOf, snap.sources, snap.status, snap.reviewNotes, snap.anchorClue],
    )
    const snapshotId = Number(snapshot.rows[0].id)

    // Reserve item ids up front so aliases can reference them in one batch.
    const ids = await db.query(
      `select nextval(pg_get_serial_sequence('items', 'id'))::bigint as id from generate_series(1, $1)`,
      [snap.items.length],
    )
    const itemIds: string[] = ids.rows.map((r) => String(r.id))

    await db.query(
      `insert into items (id, snapshot_id, rank, title, metric_value, fuzzy_ok)
       overriding system value
       select id, $1, rank, title, metric_value, fuzzy_ok
       from unnest($2::bigint[], $3::smallint[], $4::text[], $5::numeric[], $6::boolean[])
         as t(id, rank, title, metric_value, fuzzy_ok)`,
      [
        snapshotId,
        itemIds,
        snap.items.map((i) => i.rank),
        snap.items.map((i) => i.title),
        snap.items.map((i) => i.metricValue),
        snap.items.map((i) => i.fuzzyOk),
      ],
    )

    const aliasRows = snap.items.flatMap((item, i) =>
      item.aliases.map((a) => ({ itemId: itemIds[i], alias: a.alias, normalized: a.normalized })),
    )
    await db.query(
      `insert into item_aliases (item_id, snapshot_id, alias, normalized)
       select item_id, $1, alias, normalized
       from unnest($2::bigint[], $3::text[], $4::text[]) as t(item_id, alias, normalized)`,
      [snapshotId, aliasRows.map((r) => r.itemId), aliasRows.map((r) => r.alias), aliasRows.map((r) => r.normalized)],
    )

    await db.query(
      `insert into candidates (snapshot_id, name, normalized, metric_value)
       select $1, name, normalized, metric_value
       from unnest($2::text[], $3::text[], $4::numeric[]) as t(name, normalized, metric_value)`,
      [
        snapshotId,
        snap.candidates.map((x) => x.name),
        snap.candidates.map((x) => x.normalized),
        snap.candidates.map((x) => x.metricValue),
      ],
    )

    return {
      categoryId,
      snapshotId,
      items: snap.items.length,
      aliases: aliasRows.length,
      candidates: snap.candidates.length,
      replacedSnapshotId,
    }
  })
}
