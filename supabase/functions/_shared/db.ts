/**
 * Database access for the edge functions. Service role only: the daily tables
 * have RLS on with no policies and no grants to anon/authenticated, so this
 * client (SUPABASE_SERVICE_ROLE_KEY) is the only way in.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.49.1'
import type { CategoryInfo, GuessResult, MetricFormat, TimerVariant } from './contracts.ts'
import { serviceCredentials } from './config.ts'
import { buildGameList, buildSuggestionPool, type GameList, type ListItem } from './game.ts'
import { ApiFailure } from './http.ts'
import { computeStreak, type Streak } from './streak.ts'

export type Db = SupabaseClient

let client: Db | null = null

export function serviceClient(): Db {
  if (client) return client
  const { url, serviceRoleKey } = serviceCredentials()
  client = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return client
}

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? 'unknown error'}`)
}

/** Reads every page of a query (PostgREST caps a response at max_rows). */
async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  what: string,
): Promise<T[]> {
  const size = 1000
  const rows: T[] = []
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error || !data) fail(what, error)
    rows.push(...data)
    if (data.length < size) return rows
  }
}

const toNumber = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))
const toIso = (v: string): string => new Date(v).toISOString()

// ---------------------------------------------------------------------------
// Puzzles
// ---------------------------------------------------------------------------

export interface PuzzleRow {
  puzzleNo: number
  puzzleDate: string
  endsAt: string
  snapshotId: number
  anchorClue: string | null
}

/** Today's puzzle (puzzle_date_for(now())) when puzzleNo is omitted. */
export async function loadPuzzle(db: Db, puzzleNo?: number): Promise<PuzzleRow | null> {
  const { data, error } = await db.rpc('daily_puzzle', puzzleNo === undefined ? {} : { p_puzzle_no: puzzleNo })
  if (error) fail('daily_puzzle', error)
  const row = (data as Array<Record<string, unknown>> | null)?.[0]
  if (!row) return null
  return {
    puzzleNo: Number(row.puzzle_no),
    puzzleDate: String(row.puzzle_date),
    endsAt: toIso(String(row.ends_at)),
    snapshotId: Number(row.snapshot_id),
    anchorClue: (row.anchor_clue as string | null) ?? null,
  }
}

export async function loadTodaysPuzzle(db: Db): Promise<PuzzleRow> {
  const puzzle = await loadPuzzle(db)
  if (!puzzle) throw new ApiFailure('no_puzzle_today', 'No puzzle is scheduled for today.')
  return puzzle
}

/**
 * The snapshot a puzzle is played on. Always the main one for now; swapping
 * in daily_puzzles.backup_snapshot_id (out of scope) only needs this function
 * to return it, since everything else keys off the id it returns.
 */
export function activeSnapshotId(puzzle: PuzzleRow): number {
  return puzzle.snapshotId
}

// ---------------------------------------------------------------------------
// Snapshots (frozen, so cached for the life of the worker)
// ---------------------------------------------------------------------------

export interface Snapshot {
  id: number
  category: CategoryInfo
  /** snapshots.anchor_clue: the content file's own clue, if any. */
  anchorClue: string | null
  list: GameList
  suggestionPool: string[]
}

const snapshotCache = new Map<number, Promise<Snapshot>>()

export function loadSnapshot(db: Db, snapshotId: number): Promise<Snapshot> {
  let cached = snapshotCache.get(snapshotId)
  if (!cached) {
    cached = fetchSnapshot(db, snapshotId)
    snapshotCache.set(snapshotId, cached)
    cached.catch(() => snapshotCache.delete(snapshotId))
  }
  return cached
}

async function fetchSnapshot(db: Db, snapshotId: number): Promise<Snapshot> {
  const { data: snap, error } = await db
    .from('snapshots')
    .select('id, as_of, anchor_clue, categories(slug, display_name, metric_label, metric_format, item_noun, source_note)')
    .eq('id', snapshotId)
    .single()
  if (error || !snap) fail(`snapshot ${snapshotId}`, error)
  const cat = (Array.isArray(snap.categories) ? snap.categories[0] : snap.categories) as Record<string, unknown>

  const [itemRows, aliasRows, candidateRows] = await Promise.all([
    fetchAll<Record<string, unknown>>(
      (from, to) =>
        db.from('items').select('id, rank, title, metric_value, fuzzy_ok')
          .eq('snapshot_id', snapshotId).order('id').range(from, to),
      'items',
    ),
    fetchAll<Record<string, unknown>>(
      (from, to) =>
        db.from('item_aliases').select('item_id, normalized')
          .eq('snapshot_id', snapshotId).order('item_id').order('normalized').range(from, to),
      'item_aliases',
    ),
    fetchAll<Record<string, unknown>>(
      (from, to) =>
        db.from('candidates').select('name, normalized')
          .eq('snapshot_id', snapshotId).order('normalized').range(from, to),
      'candidates',
    ),
  ])

  const spellings = new Map<number, string[]>()
  for (const a of aliasRows) {
    const id = Number(a.item_id)
    const list = spellings.get(id) ?? []
    list.push(String(a.normalized))
    spellings.set(id, list)
  }
  const items: ListItem[] = itemRows
    .map((r) => ({
      id: Number(r.id),
      rank: Number(r.rank),
      title: String(r.title),
      metricValue: toNumber(r.metric_value),
      fuzzyOk: Boolean(r.fuzzy_ok),
      normalized: spellings.get(Number(r.id)) ?? [],
    }))
    .sort((a, b) => a.rank - b.rank || a.id - b.id)

  return {
    id: Number(snap.id),
    category: {
      slug: String(cat.slug),
      displayName: String(cat.display_name),
      metricLabel: (cat.metric_label as string | null) ?? null,
      metricFormat: cat.metric_format as MetricFormat,
      itemNoun: (cat.item_noun as string | null) ?? null,
      asOf: toIso(String(snap.as_of)),
      sourceNote: (cat.source_note as string | null) ?? null,
    },
    anchorClue: (snap.anchor_clue as string | null) ?? null,
    list: buildGameList(items, candidateRows.map((c) => String(c.normalized))),
    suggestionPool: buildSuggestionPool(
      items.map((i) => i.title),
      candidateRows.map((c) => String(c.name)),
    ),
  }
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export interface SessionRow {
  id: string
  user_id: string
  puzzle_no: number
  variant: TimerVariant
  started_at: string
  current_guess_started_at: string | null
  guesses: GuessResult[]
  score: number
  finished_at: string | null
  hint_used_at: string | null
}

const SESSION_COLUMNS =
  'id, user_id, puzzle_no, variant, started_at, current_guess_started_at, guesses, score, finished_at, hint_used_at'

export async function findSession(db: Db, userId: string, puzzleNo: number): Promise<SessionRow | null> {
  const { data, error } = await db.from('sessions').select(SESSION_COLUMNS)
    .eq('user_id', userId).eq('puzzle_no', puzzleNo).maybeSingle()
  if (error) fail('find session', error)
  return (data as SessionRow | null) ?? null
}

/** A session by id, only if it belongs to this anonymous id (otherwise it does not exist). */
export async function loadOwnedSession(db: Db, sessionId: string, userId: string): Promise<SessionRow> {
  const { data, error } = await db.from('sessions').select(SESSION_COLUMNS)
    .eq('id', sessionId).eq('user_id', userId).maybeSingle()
  if (error) fail('load session', error)
  if (!data) throw new ApiFailure('session_not_found', 'No such session.')
  return data as SessionRow
}

/**
 * Creates the player's session for a puzzle, or returns the one that already
 * exists: the (user_id, puzzle_no) unique key makes Start idempotent even when
 * two Start requests race.
 */
export async function createOrFindSession(
  db: Db,
  row: { userId: string; puzzleNo: number; variant: TimerVariant; now: Date },
): Promise<{ session: SessionRow; created: boolean }> {
  const { data, error } = await db.from('sessions')
    .insert({
      user_id: row.userId,
      puzzle_no: row.puzzleNo,
      variant: row.variant,
      started_at: row.now.toISOString(),
      current_guess_started_at: row.now.toISOString(),
    })
    .select(SESSION_COLUMNS)
    .single()
  if (!error && data) return { session: data as SessionRow, created: true }
  if (error?.code !== '23505') fail('create session', error)
  const existing = await findSession(db, row.userId, row.puzzleNo)
  if (!existing) fail('create session (lost race, then not found)', error)
  return { session: existing, created: false }
}

export interface MissLogRow {
  raw: string
  normalized: string
  nearest_item_id: number | null
}

/**
 * Writes new guesses if, and only if, the session still has `expectedCount`
 * guesses and is unfinished (see daily_commit_guesses). False means another
 * request got there first.
 */
export async function commitGuesses(
  db: Db,
  args: {
    sessionId: string
    expectedCount: number
    guesses: GuessResult[]
    score: number
    clock: Date | null
    finishedAt: Date | null
    tallyItemIds: number[]
    misses: MissLogRow[]
  },
): Promise<boolean> {
  const { data, error } = await db.rpc('daily_commit_guesses', {
    p_session_id: args.sessionId,
    p_expected_count: args.expectedCount,
    p_guesses: args.guesses,
    p_score: args.score,
    p_clock: args.clock?.toISOString() ?? null,
    p_finished_at: args.finishedAt?.toISOString() ?? null,
    p_tally_item_ids: args.tallyItemIds,
    p_misses: args.misses,
  })
  if (error) fail('daily_commit_guesses', error)
  return data === true
}

// ---------------------------------------------------------------------------
// Crowd
// ---------------------------------------------------------------------------

/** Finished sessions today in a variant. */
export async function finishedPlayers(db: Db, puzzleNo: number, variant: TimerVariant): Promise<number> {
  const { count, error } = await db.from('sessions').select('id', { count: 'exact', head: true })
    .eq('puzzle_no', puzzleNo).eq('variant', variant).not('finished_at', 'is', null)
  if (error) fail('count finished players', error)
  return count ?? 0
}

/** Finished sessions today in a variant that used the hint. */
export async function finishedHintUsers(db: Db, puzzleNo: number, variant: TimerVariant): Promise<number> {
  const { count, error } = await db.from('sessions').select('id', { count: 'exact', head: true })
    .eq('puzzle_no', puzzleNo).eq('variant', variant).not('finished_at', 'is', null)
    .not('hint_used_at', 'is', null)
  if (error) fail('count hint users', error)
  return count ?? 0
}

/**
 * Records that the player asked for the hint. Only an unfinished session is
 * marked, and only once; the clock is left alone. Returns the up-to-date row.
 */
export async function markHintUsed(db: Db, row: SessionRow, now: Date): Promise<SessionRow> {
  if (row.hint_used_at !== null || row.finished_at !== null) return row
  const { error } = await db.from('sessions').update({ hint_used_at: now.toISOString() })
    .eq('id', row.id).is('hint_used_at', null).is('finished_at', null)
  if (error) fail('mark hint used', error)
  return loadOwnedSession(db, row.id, row.user_id)
}

/** guess_tallies.hits per item for a puzzle and variant. */
export async function loadTallies(
  db: Db,
  puzzleNo: number,
  variant: TimerVariant,
  itemId?: number,
): Promise<Map<number, number>> {
  let query = db.from('guess_tallies').select('item_id, hits').eq('puzzle_no', puzzleNo).eq('variant', variant)
  if (itemId !== undefined) query = query.eq('item_id', itemId)
  const { data, error } = await query
  if (error) fail('load tallies', error)
  return new Map((data ?? []).map((r) => [Number(r.item_id), Number(r.hits)]))
}

export interface CrowdStats {
  players: number
  atOrBelow: number
  histogram: number[]
}

export async function loadCrowdStats(
  db: Db,
  puzzleNo: number,
  variant: TimerVariant,
  score: number,
): Promise<CrowdStats> {
  const { data, error } = await db.rpc('daily_crowd_stats', {
    p_puzzle_no: puzzleNo,
    p_variant: variant,
    p_score: score,
  })
  if (error || !data) fail('daily_crowd_stats', error)
  const stats = data as { players: number; at_or_below: number; histogram: number[] }
  return {
    players: Number(stats.players),
    atOrBelow: Number(stats.at_or_below),
    histogram: stats.histogram.map(Number),
  }
}

// ---------------------------------------------------------------------------
// Streak (not in the contract yet; see streak.ts)
// ---------------------------------------------------------------------------

/** Puzzle numbers this player has finished, for computeStreak(). */
export async function loadPlayedPuzzleNos(db: Db, userId: string): Promise<number[]> {
  const rows = await fetchAll<Record<string, unknown>>(
    (from, to) =>
      db.from('sessions').select('puzzle_no').eq('user_id', userId)
        .not('finished_at', 'is', null).order('puzzle_no').range(from, to),
    'played puzzles',
  )
  return rows.map((r) => Number(r.puzzle_no))
}

/** A player's current and best streak of consecutive puzzle numbers, as of `currentPuzzleNo`. */
export async function loadUserStreak(db: Db, userId: string, currentPuzzleNo: number): Promise<Streak> {
  return computeStreak(await loadPlayedPuzzleNos(db, userId), currentPuzzleNo)
}
