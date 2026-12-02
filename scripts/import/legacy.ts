/**
 * One-off converter: the 15 legacy per-category tables -> content snapshot
 * JSON files, content/snapshots/<slug>/<date>.json.
 *
 * Legacy lists have no metric values and no off-list candidates, so the files
 * it writes are deliberately incomplete:
 * - metricFormat 'none' and anchorClue "TODO: write a clue" (schedule refuses
 *   the placeholder until a human writes one);
 * - candidates: only rows ranked past 100, if a table has any. Usually that is
 *   far fewer than the 50 the schema requires, so these files import only with
 *   `import --legacy-allow-few-candidates`, and schedule refuses them unless
 *   given `--allow-few-candidates`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import type { ContentSnapshot } from '../../supabase/functions/_shared/contracts.ts'
import { normalizeTitle } from '../../supabase/functions/_shared/matcher.ts'
import { prepareSnapshot, SnapshotError, TODO_CLUE } from './prepare.ts'

/**
 * Copied from AVAILABLE_CATEGORIES in src/hooks/useSupabase.ts (scripts must
 * not import the client). Slug and family are new; the display name is the
 * table name, which is what the old game showed.
 */
export const LEGACY_TABLES: Array<{ table: string; slug: string; family: string; itemNoun: string }> = [
  { table: 'grossing movies', slug: 'highest-grossing-movies', family: 'movies', itemNoun: 'movie' },
  { table: 'most streamed songs', slug: 'most-streamed-songs', family: 'music', itemNoun: 'song' },
  { table: 'most followed instagram accounts', slug: 'most-followed-instagram-accounts', family: 'social', itemNoun: 'account' },
  { table: 'most visited countries', slug: 'most-visited-countries', family: 'geography', itemNoun: 'country' },
  { table: 'espn athletes', slug: 'espn-athletes', family: 'sports', itemNoun: 'athlete' },
  { table: 'most popular boy names', slug: 'most-popular-boy-names', family: 'names', itemNoun: 'name' },
  { table: 'most popular girl names', slug: 'most-popular-girl-names', family: 'names', itemNoun: 'name' },
  { table: 'companies by market cap', slug: 'companies-by-market-cap', family: 'business', itemNoun: 'company' },
  { table: 'most common words', slug: 'most-common-words', family: 'language', itemNoun: 'word' },
  { table: 'video games', slug: 'video-games', family: 'gaming', itemNoun: 'video game' },
  { table: 'most streamed artists', slug: 'most-streamed-artists', family: 'music', itemNoun: 'artist' },
  { table: 'universities', slug: 'universities', family: 'education', itemNoun: 'university' },
  { table: 'most popular anime', slug: 'most-popular-anime', family: 'anime', itemNoun: 'anime' },
  { table: 'most populated cities', slug: 'most-populated-cities', family: 'geography', itemNoun: 'city' },
  { table: 'largest subreddits', slug: 'largest-subreddits', family: 'social', itemNoun: 'subreddit' },
]

export interface LegacyRow {
  rank: number | null
  title: string | null
  aliases: string[] | null
  category: string | null
}

export interface ConvertOptions {
  outDir: string
  /** Only these table names (default: all 15). */
  tables?: string[]
  /** Stamped as asOf; the legacy tables record no fetch time. Default: now. */
  asOf?: string
}

export interface ConvertReport {
  table: string
  file: string | null
  items: number
  candidates: number
  /** Notes from the conversion and from running the importer's checks on the result. */
  notes: string[]
  importable: boolean
}

/** Builds the snapshot for one legacy table. Pure, for testing. */
export function legacyRowsToSnapshot(
  spec: { table: string; slug: string; family: string; itemNoun?: string },
  rows: LegacyRow[],
  asOf: string,
): { snapshot: ContentSnapshot; notes: string[] } {
  const notes: string[] = []
  const items: ContentSnapshot['items'] = []
  const candidates: ContentSnapshot['candidates'] = []
  for (const row of rows) {
    const title = row.title?.trim()
    if (!title || row.rank === null || !Number.isInteger(row.rank) || row.rank < 1) {
      notes.push(`skipped row ${JSON.stringify(row)}: needs a title and a positive integer rank`)
      continue
    }
    if (row.rank > 100) {
      // Ranked just off the list: a real off-list candidate.
      candidates.push({ name: title, metricValue: null })
      continue
    }
    const own = normalizeTitle(title)
    const seen = new Set([own])
    const aliases: string[] = []
    for (const a of row.aliases ?? []) {
      const alias = a?.trim()
      if (!alias) continue
      const n = normalizeTitle(alias)
      if (seen.has(n)) continue // the title is implied; drop repeats
      seen.add(n)
      aliases.push(alias)
    }
    items.push({ rank: row.rank, title, metricValue: null, aliases })
  }
  items.sort((a, b) => a.rank - b.rank)

  const date = asOf.slice(0, 10)
  const snapshot: ContentSnapshot = {
    category: {
      slug: spec.slug,
      displayName: spec.table,
      family: spec.family,
      metricLabel: null,
      metricFormat: 'none',
      ...(spec.itemNoun ? { itemNoun: spec.itemNoun } : {}),
      difficulty: 3,
      sourceNote:
        `Converted on ${date} from the legacy table "${spec.table}". ` +
        `No metric values and no off-list candidates: write the anchor clue and add at least 50 candidates before scheduling.`,
    },
    asOf,
    sources: [`legacy-table:${encodeURIComponent(spec.table)}`],
    items,
    candidates,
    anchorClue: TODO_CLUE,
    review: { nearTies: [], fuzzyCollisions: [], approvedBy: null },
  }
  return { snapshot, notes }
}

export async function convertLegacy(options: ConvertOptions): Promise<ConvertReport[]> {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY')
  const supabase = createClient(url, key, { auth: { persistSession: false } })
  const asOf = options.asOf ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

  const specs = options.tables
    ? options.tables.map((t) => {
        const spec = LEGACY_TABLES.find((s) => s.table === t)
        if (!spec) throw new Error(`unknown legacy table "${t}"`)
        return spec
      })
    : LEGACY_TABLES

  const reports: ConvertReport[] = []
  for (const spec of specs) {
    const { data, error } = await supabase
      .from(spec.table)
      .select('rank, title, aliases, category')
      .order('rank', { ascending: true })
      .range(0, 999)
    if (error) {
      reports.push({ table: spec.table, file: null, items: 0, candidates: 0, notes: [`read failed: ${error.message}`], importable: false })
      continue
    }
    const { snapshot, notes } = legacyRowsToSnapshot(spec, (data ?? []) as LegacyRow[], asOf)

    let importable = true
    try {
      const prepared = prepareSnapshot(snapshot, { legacyAllowFewCandidates: true })
      notes.push(...prepared.warnings)
    } catch (e) {
      importable = false
      if (e instanceof SnapshotError) notes.push(...e.problems.map((p) => `must fix before import: ${p}`))
      else throw e
    }

    const file = join(options.outDir, spec.slug, `${asOf.slice(0, 10)}.json`)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(snapshot, null, 2) + '\n')
    reports.push({ table: spec.table, file, items: snapshot.items.length, candidates: snapshot.candidates.length, notes, importable })
  }
  return reports
}
