/**
 * Turns a content snapshot file into the rows the database stores.
 *
 * Pure: no database, no file system. The importer writes the result in one
 * transaction; the seed builder renders it as SQL. Both go through here so the
 * rules live in one place.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Ajv2020 } from 'ajv/dist/2020.js'
import addFormatsModule from 'ajv-formats'
import type { ContentSnapshot, MetricFormat } from '../../supabase/functions/_shared/contracts.ts'
import { compactTitle, normalizeTitle, withFuzzyFlags } from '../../supabase/functions/_shared/matcher.ts'

/**
 * Below this many off-list candidates, plausible wrong guesses are more likely to
 * be typo-corrected into a list entry instead of being a clean miss.
 */
export const MIN_CANDIDATES = 50

/** Placeholder clue the legacy converter writes; schedule refuses it. */
export const TODO_CLUE = 'TODO: write a clue'

export interface PrepareOptions {
  /**
   * Legacy lists (converted from the old per-category tables) have no
   * off-list candidates. This skips the schema's "at least 50 candidates"
   * rule and records `legacyFewCandidates` in review_notes. The schedule
   * command still refuses such a snapshot unless told otherwise.
   */
  legacyAllowFewCandidates?: boolean
}

export interface PreparedAlias {
  alias: string
  normalized: string
}

export interface PreparedItem {
  rank: number
  title: string
  metricValue: number | null
  fuzzyOk: boolean
  /** The title first, then every other distinct spelling. */
  aliases: PreparedAlias[]
}

export interface PreparedCandidate {
  name: string
  normalized: string
  metricValue: number | null
}

export interface PreparedSnapshot {
  category: {
    slug: string
    displayName: string
    family: string
    metricLabel: string | null
    metricFormat: MetricFormat
    difficulty: number
    sourceNote: string | null
  }
  asOf: string
  sources: string[]
  anchorClue: string | null
  status: 'draft' | 'approved'
  reviewNotes: Record<string, unknown>
  items: PreparedItem[]
  candidates: PreparedCandidate[]
  /** Things worth a look that do not block the import. */
  warnings: string[]
}

/** A file that must not be imported. `problems` lists every reason found. */
export class SnapshotError extends Error {
  readonly problems: string[]
  constructor(problems: string[]) {
    super(`snapshot rejected:\n  - ${problems.join('\n  - ')}`)
    this.name = 'SnapshotError'
    this.problems = problems
  }
}

// ---------------------------------------------------------------------------
// JSON Schema
// ---------------------------------------------------------------------------

const SCHEMA_PATH = fileURLToPath(new URL('../../content/snapshot.schema.json', import.meta.url))

type Validator = ((data: unknown) => boolean) & {
  errors?: Array<{ instancePath: string; message?: string }> | null
}
const validators = new Map<string, Validator>()

function schemaValidator(allowFewCandidates: boolean): Validator {
  const key = allowFewCandidates ? 'legacy' : 'strict'
  const cached = validators.get(key)
  if (cached) return cached
  const schema = JSON.parse(readFileSync(SCHEMA_PATH, 'utf8'))
  if (allowFewCandidates) delete schema.properties.candidates.minItems
  // The schema's if/then is valid JSON Schema but trips ajv's stylistic strict checks.
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, strictRequired: false })
  // ajv-formats is CommonJS; under Node's ESM loader the function sits on .default.
  const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ??
    addFormatsModule) as unknown as (a: Ajv2020) => void
  addFormats(ajv)
  const validate = ajv.compile(schema) as Validator
  validators.set(key, validate)
  return validate
}

// ---------------------------------------------------------------------------
// prepareSnapshot
// ---------------------------------------------------------------------------

export function prepareSnapshot(raw: unknown, options: PrepareOptions = {}): PreparedSnapshot {
  const legacy = options.legacyAllowFewCandidates === true
  const validate = schemaValidator(legacy)
  if (!validate(raw)) {
    throw new SnapshotError(
      (validate.errors ?? []).map((e) => `schema: ${e.instancePath || '/'} ${e.message ?? 'is invalid'}`),
    )
  }
  const file = raw as ContentSnapshot
  const problems: string[] = []
  const warnings: string[] = []

  // --- Ranks: competition ranking (1, 2, 2, 4…), nothing past 100 ----------
  const items = file.items
    .map((item, fileIndex) => ({ item, fileIndex }))
    .sort((a, b) => a.item.rank - b.item.rank || a.fileIndex - b.fileIndex)
    .map(({ item }) => item)
  items.forEach((item, i) => {
    const expected = i > 0 && items[i - 1].rank === item.rank ? item.rank : i + 1
    if (item.rank !== expected) {
      problems.push(
        `ranks: "${item.title}" has rank ${item.rank} but sits at position ${i + 1}; ` +
          `expected ${expected} (ties share a rank and the next rank skips: 1, 2, 2, 4)`,
      )
    }
  })

  // --- Items and their spellings -----------------------------------------
  // Keyed by the compact spelling (spaces removed): the matcher ignores spaces,
  // so "spider man" and "spiderman" are the same spelling.
  const owner = new Map<string, number>() // compact spelling -> index in `prepared`
  const prepared: PreparedItem[] = items.map((item, index) => {
    const spellings = [item.title, ...item.aliases]
    const aliases: PreparedAlias[] = []
    for (const alias of spellings) {
      const normalized = normalizeTitle(alias)
      if (normalized === '') {
        problems.push(`#${item.rank} "${item.title}": "${alias}" normalizes to an empty string`)
        continue
      }
      const other = owner.get(compactTitle(normalized))
      if (other !== undefined && other !== index) {
        const o = items[other]
        problems.push(
          `"${alias}" (normalized "${normalized}") is a spelling of both ` +
            `#${o.rank} "${o.title}" and #${item.rank} "${item.title}"`,
        )
        continue
      }
      if (other === index) continue // same item, same spelling after normalizing: keep the first
      owner.set(compactTitle(normalized), index)
      aliases.push({ alias, normalized })
    }
    return {
      rank: item.rank,
      title: item.title,
      metricValue: item.metricValue,
      fuzzyOk: true,
      aliases,
    }
  })

  // --- Off-list candidates -------------------------------------------------
  const candidates: PreparedCandidate[] = []
  const candidateSet = new Set<string>()
  for (const c of file.candidates) {
    const normalized = normalizeTitle(c.name)
    if (normalized === '') {
      problems.push(`candidate "${c.name}" normalizes to an empty string`)
      continue
    }
    const compact = compactTitle(normalized)
    const item = owner.get(compact)
    if (item !== undefined) {
      const it = prepared[item]
      problems.push(
        `candidate "${c.name}" (normalized "${normalized}") is also a spelling of #${it.rank} "${it.title}"`,
      )
      continue
    }
    if (candidateSet.has(compact)) {
      warnings.push(`candidate "${c.name}" repeats an earlier candidate after normalizing; kept the first`)
      continue
    }
    candidateSet.add(compact)
    candidates.push({ name: c.name, normalized, metricValue: c.metricValue })
  }
  if (candidates.length < MIN_CANDIDATES) {
    const message = `only ${candidates.length} distinct off-list candidates (need ${MIN_CANDIDATES})`
    if (legacy) warnings.push(`${message}; allowed by the legacy override, schedule will refuse it`)
    else problems.push(message)
  }

  // --- Fuzzy collisions: exact matches only for both sides ----------------
  for (const pair of file.review.fuzzyCollisions) {
    const sides = pair.map((name) => {
      const compact = compactTitle(normalizeTitle(name))
      return { name, item: owner.get(compact), candidate: candidateSet.has(compact) }
    })
    for (const side of sides) {
      if (side.item === undefined && !side.candidate) {
        problems.push(`review.fuzzyCollisions: "${side.name}" is neither a list item nor a candidate`)
      }
      if (side.item !== undefined) prepared[side.item].fuzzyOk = false
    }
    if (sides.every((s) => s.item === undefined && s.candidate)) {
      warnings.push(`review.fuzzyCollisions: ["${pair[0]}", "${pair[1]}"] are both off-list; nothing to do`)
    }
  }
  // The matcher's own collision check is the authority: the pipeline's list
  // above is a Python approximation. Anything it missed is turned off too.
  const flagged = withFuzzyFlags(prepared.map((p, id) => ({ id, normalized: p.aliases.map((a) => a.normalized) })))
  for (const entry of flagged) {
    if (entry.fuzzyOk || !prepared[entry.id].fuzzyOk) continue
    prepared[entry.id].fuzzyOk = false
    warnings.push(
      `#${prepared[entry.id].rank} "${prepared[entry.id].title}" is one typo from another item; ` +
        `exact matches only (review.fuzzyCollisions did not list it)`,
    )
  }

  // --- Anchor clue ----------------------------------------------------------
  const anchorClue = file.anchorClue ?? null
  if (anchorClue === null) {
    const last = prepared.filter((p) => p.rank === prepared[prepared.length - 1].rank)
    if (last.some((p) => p.metricValue === null)) {
      problems.push(
        `no anchorClue, and the last-ranked item has no metricValue, so the "#100 has …" clue cannot be generated`,
      )
    }
  } else if (anchorClue.startsWith('TODO')) {
    warnings.push(`anchorClue is a placeholder ("${anchorClue}"); schedule will refuse it until a human writes one`)
  }

  if (problems.length > 0) throw new SnapshotError(problems)

  const reviewNotes: Record<string, unknown> = { ...file.review }
  if (legacy) reviewNotes.legacyFewCandidates = candidates.length < MIN_CANDIDATES

  return {
    category: {
      slug: file.category.slug,
      displayName: file.category.displayName,
      family: file.category.family,
      metricLabel: file.category.metricLabel,
      metricFormat: file.category.metricFormat,
      difficulty: file.category.difficulty,
      sourceNote: file.category.sourceNote ?? null,
    },
    asOf: file.asOf,
    sources: file.sources,
    anchorClue,
    status: file.review.approvedBy ? 'approved' : 'draft',
    reviewNotes,
    items: prepared,
    candidates,
    warnings,
  }
}
