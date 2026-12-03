/**
 * The contract between the client (src/), the edge functions
 * (supabase/functions/) and the content importer.
 *
 * Rules for this file:
 * - Types and constants only. No imports, no runtime dependencies, so Deno
 *   (edge functions) and Vite (client) can both import it.
 * - Import it with the `.ts` extension (Deno needs it; tsconfig allows it).
 * - Changing a shape here is a cross-track change: update docs/daily-mode.md
 *   and tell every track.
 */

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export const LIST_SIZE = 100
export const MAX_GUESSES = 4
/** The visible countdown for each guess. */
export const GUESS_SECONDS = 60
/** Time to read the category before the first countdown starts. */
export const FIRST_GUESS_HEAD_START_SECONDS = 5
/** Allowance for network lag before the server rejects a late guess. */
export const GUESS_GRACE_SECONDS = 3
/**
 * The day resets at 11:59 PM here. A named zone, not an offset, so EDT and EST
 * both land on the same wall clock. See puzzle_date_for() in SQL, which is
 * where the boundary is actually decided.
 */
export const RESET_TIME_ZONE = 'America/Toronto'
export const RESET_LOCAL_TIME = '23:59'

/**
 * The timer A/B test. 'split' assigns by a stable hash of the anonymous id;
 * the other two force everyone into one variant (for sequential testing).
 */
export type TimerExperiment = 'split' | 'timed' | 'untimed'
export type TimerVariant = 'timed' | 'untimed'

export type MetricFormat = 'compact' | 'currency_usd' | 'count' | 'year' | 'none'

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

/** ISO 8601 timestamp string. */
export type Instant = string
/** YYYY-MM-DD, the New York date the puzzle day ends on. */
export type PuzzleDate = string

export interface PuzzleInfo {
  puzzleNo: number
  puzzleDate: PuzzleDate
  /** When this puzzle ends and the next one starts (its 11:59 PM New York time). */
  endsAt: Instant
}

export interface CategoryInfo {
  slug: string
  displayName: string
  /** 'followers'; null when the list has no number behind it. */
  metricLabel: string | null
  metricFormat: MetricFormat
  /** When the numbers were fetched, shown as "as of …" on results. */
  asOf: Instant
  /**
   * Credit for the data source, shown on results (e.g. "Data from Steam; not
   * endorsed by Valve"). Some sources' terms require it. Null when none.
   */
  sourceNote: string | null
}

/**
 * - hit:       matched an item in the top 100
 * - miss:      matched nothing, or matched an off-list candidate
 * - duplicate: matched an item already guessed this session (costs the guess)
 * - timeout:   the clock ran out before a guess was sent
 */
export type GuessOutcome = 'hit' | 'miss' | 'duplicate' | 'timeout'

export interface GuessResult {
  /** 0-based position in the session. */
  index: number
  /** What the player typed ('' for a timeout). */
  text: string
  outcome: GuessOutcome
  /** Set only for 'hit'. */
  rank: number | null
  /** Canonical title for 'hit' and 'duplicate'; null otherwise. */
  title: string | null
  /** The hit item's number, for "#73 · 6.8M followers". */
  metricValue: number | null
  /**
   * Share (0–100) of today's finished players in the same variant who also
   * hit this item. Null for non-hits or before anyone else has finished.
   */
  crowdPercent: number | null
  /** Time from the beginning of the guess (including any head start) to receipt on the server. */
  elapsedMs: number
}

export type SessionStatus = 'playing' | 'finished'

export interface SessionState {
  sessionId: string
  puzzle: PuzzleInfo
  variant: TimerVariant
  category: CategoryInfo
  /**
   * "#100 has 4.2M followers", or a handwritten clue for lists with no number.
   * Null until the player asks for it with POST /hint (so using it is always
   * recorded); always present once the game is finished.
   */
  anchorClue: string | null
  /** True once the player asked for the hint while playing. */
  hintUsed: boolean
  guesses: GuessResult[]
  status: SessionStatus
  score: number
  /** When the current guess's clock runs out. Null when untimed or finished. */
  guessDeadline: Instant | null
  /** Seconds represented by a full clock ring, excluding the first guess's head start. */
  guessClockSeconds?: number
  /** Server time at response, so the client can correct for clock skew. */
  serverNow: Instant
}

// ---------------------------------------------------------------------------
// Edge functions. All are POST with a JSON body. Errors use ApiError.
// The anonymous id is the player's identity; there are no accounts yet.
// ---------------------------------------------------------------------------

/** POST /functions/v1/today: what is today's puzzle, and have I played it? */
export interface TodayRequest {
  anonId: string
}
export interface TodayResponse {
  /** Deliberately has no category: that is only revealed by start. */
  puzzle: PuzzleInfo
  /** Present if this player already pressed Start today (resume or results). */
  session: SessionState | null
  serverNow: Instant
}

/**
 * POST /functions/v1/start: reveal the category and start the first clock.
 * Idempotent: a second call returns the existing session unchanged.
 */
export interface StartRequest {
  anonId: string
  /** Must be today's puzzle; anything else is ApiError 'puzzle_not_live'. */
  puzzleNo: number
}
export interface StartResponse {
  session: SessionState
}

/**
 * POST /functions/v1/guess: send one guess.
 * Send text '' when the client's clock has run out; the server also records a
 * timeout on its own if a guess arrives after deadline + GUESS_GRACE_SECONDS.
 */
export interface GuessRequest {
  anonId: string
  sessionId: string
  text: string
}
export interface GuessResponse {
  result: GuessResult
  session: SessionState
}

/**
 * POST /functions/v1/hint: show the anchor clue. Records the hint as used (if
 * the game is still being played) and returns the session with anchorClue set.
 * Idempotent; doesn't touch the clock.
 */
export interface HintRequest {
  anonId: string
  sessionId: string
}
export interface HintResponse {
  session: SessionState
}

/** POST /functions/v1/reveal: your hits with crowd shares, and crowd stats. Finished sessions only. */
export interface RevealRequest {
  anonId: string
  sessionId: string
}
export interface RevealItem {
  rank: number
  title: string
  metricValue: number | null
  /** Share (0–100) of today's players in your variant who hit this item. */
  crowdPercent: number
}
export interface RevealResponse {
  /** Only the items this player hit. Unfound answers are never sent: others are still playing. */
  items: RevealItem[]
  /**
   * Share (0–100) of today's players in your variant who hit each rank: index 0
   * is #1 … index 99 is #100. Numbers only, so the board can say "12% found #87"
   * without naming it.
   */
  foundByRank: number[]
  crowd: {
    /** Finished players today in your variant. */
    players: number
    /** 40 buckets of 10 points: index 0 is scores 0–9 … index 39 is 390–394. */
    scoreHistogram: number[]
    /** Share (0–100) of those players you scored at or above. */
    yourPercentile: number
    /** Share (0–100) of those players who used the hint. */
    hintPercent: number
  }
}

export type ApiErrorCode =
  | 'bad_request'
  | 'puzzle_not_live'   // not today's puzzle (stale tab across the reset)
  | 'no_puzzle_today'   // nothing scheduled for today (a content gap); show a friendly message
  | 'session_not_found'
  | 'session_finished'  // guess after the 4th guess
  | 'not_finished'      // reveal before the game ended
  | 'internal'

export interface ApiError {
  error: { code: ApiErrorCode; message: string }
}

// ---------------------------------------------------------------------------
// Content file format: what the pipeline writes and the importer reads.
// One file per frozen list: content/snapshots/<slug>/<asOf date>.json
// JSON Schema twin: content/snapshot.schema.json (keep them in step).
// ---------------------------------------------------------------------------

export interface ContentSnapshot {
  category: {
    slug: string
    displayName: string
    family: string
    metricLabel: string | null
    metricFormat: MetricFormat
    /** 1 easiest … 5 hardest. */
    difficulty: number
    sourceNote?: string
  }
  asOf: Instant
  sources: string[]
  /** Exactly the entries ranked 1–100. Ties share a rank. */
  items: ContentItem[]
  /** Considered but off the list. At least 50: an exact match is a clean miss, never corrected into a list entry. */
  candidates: ContentCandidate[]
  /** Overrides the generated "#100 has …" clue. Required when metricFormat is 'none'. */
  anchorClue?: string
  review: {
    /** Pairs of adjacent ranks in 85–100 whose metrics differ by under 1%. */
    nearTies: Array<{ ranks: [number, number]; gapPercent: number }>
    /** Entries within one typo of each other; the importer sets fuzzy_ok=false on both. */
    fuzzyCollisions: Array<[string, string]>
    approvedBy: string | null
  }
}

export interface ContentItem {
  rank: number
  title: string
  metricValue: number | null
  /** Other accepted spellings. The title itself is implied, don't repeat it. */
  aliases: string[]
}

export interface ContentCandidate {
  name: string
  metricValue: number | null
}
