/**
 * Guess matching. Owned by track B (see docs/daily-mode.md).
 *
 * Pure TypeScript, no imports: used by the edge functions (Deno), the content
 * importer (Node) and, until the daily client ships, the old client.
 *
 * Step 0 ships the signatures and a first normalizeTitle so other tracks can
 * build against them. Track B owns the rules and may change normalizeTitle;
 * if it does, the importer's renormalize step must be re-run.
 */

/**
 * Cleanup applied to every title, alias, candidate and guess before comparing:
 * accents folded (é → e), lowercase, & → and, punctuation dropped (letters and
 * digits in any script kept), whitespace collapsed, a leading "the" dropped.
 */
export function normalizeTitle(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^the /, '')
}

/** One item in the list, with all its spellings already normalized. */
export interface MatchEntry {
  id: number
  /** normalizeTitle() of the title and every alias. */
  normalized: string[]
  /** False when another entry is one typo away; exact matches only. */
  fuzzyOk: boolean
}

export type MatchResult =
  /** Exactly one item matched, by exact spelling or an allowed typo. */
  | { kind: 'hit'; id: number; via: 'exact' | 'typo' }
  /** The guess is exactly an off-list candidate: a clean miss. */
  | { kind: 'off_list' }
  /** Nothing matched, or a typo was close to more than one entry. */
  | { kind: 'none' }

/**
 * Match one guess against a list.
 *
 * @param guess      Raw text the player typed.
 * @param entries    The list's items.
 * @param offList    normalizeTitle() of every off-list candidate.
 */
export function matchGuess(
  guess: string,
  entries: MatchEntry[],
  offList: ReadonlySet<string>,
): MatchResult {
  void guess
  void entries
  void offList
  throw new Error('matchGuess: not implemented yet (track B)')
}
