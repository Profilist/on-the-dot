/**
 * Guess matching. Owned by track B (see docs/daily-mode.md).
 *
 * Pure TypeScript, no imports: used by the edge functions (Deno), the content
 * importer (Node) and, until the daily client ships, the old client.
 *
 * If normalizeTitle changes, the importer's renormalize step must be re-run.
 *
 * ## Rules (docs/daily-mode.md, "Matching rules")
 *
 * 1. Exact: the guess equals an item's title or alias, compared by
 *    `compactTitle(normalizeTitle(…))`. If two items share that spelling the
 *    guess is ambiguous and matches nothing.
 * 2. Off-list: the guess exactly equals an off-list candidate → `off_list`. It
 *    is never corrected into a list item.
 * 3. Typo: accepted only if all of these hold:
 *    - the guess is one edit from the item (insert, delete, substitute, or swap
 *      two adjacent letters), counted over the whole guess;
 *    - exactly one item is within one edit, and no off-list candidate is;
 *    - the item has `fuzzyOk`;
 *    - the word of the list spelling that the edit lands in is at least 6
 *      letters, contains no digits, and its first letter is untouched (no
 *      substitution, deletion or swap of it, and nothing inserted before it);
 *    - no digit is typed in, and the word is not in a script where one
 *      character is a syllable or a word (Han, Hiragana, Katakana, Hangul);
 *      one "typo" there is a different name, not a slip.
 *    The edit's word is taken from the list's spelling, not from the guess, so
 *    "spidr man" and "spidrman" behave the same.
 * 4. No partial names: "taylor" matches Taylor Swift only through an alias.
 *
 * ## Spaces and hyphens
 *
 * Spaces never matter for matching: "Spider-Man", "Spiderman" and
 * "Spider Man" are the same guess. normalizeTitle turns hyphens, dashes,
 * slashes and underscores into spaces (so the words stay visible, which the
 * typo rule needs), and matchGuess compares with every space removed
 * (`compactTitle`). The only cost is that two different names that differ
 * only by spacing ("Pen Island" / "Penis Land") would collide; that is
 * vanishingly rare in a top-100 list and findFuzzyCollisions reports it.
 *
 * Because of this, the stored `normalized` strings keep their spaces. Anything
 * comparing them outside matchGuess (e.g. SQL) must compare
 * `compactTitle(normalized)`, not `normalized` itself.
 */

/** Letters that Unicode decomposition does not fold to plain Latin. */
const LETTER_FOLDS: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ı: 'i',
  ħ: 'h',
}

/**
 * Cleanup applied to every title, alias, candidate and guess before comparing:
 * compatibility forms unified (ﬁ → fi, fullwidth → ASCII), Latin accents folded
 * (é → e, ø → o, ß → ss) while marks other scripts need (Japanese dakuten,
 * Devanagari vowel signs) are kept, lowercase, & → and, hyphens/dashes/slashes
 * → space, other punctuation dropped, whitespace collapsed, a leading "the"
 * dropped.
 */
export function normalizeTitle(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ßæœøłđðþıħ]/g, (ch) => LETTER_FOLDS[ch])
    .normalize('NFC')
    .replace(/&/g, ' and ')
    .replace(/[\p{Pd}/_\\]/gu, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^the /, '')
}

/** The form matchGuess compares: a normalized title with its spaces removed. */
export function compactTitle(normalized: string): string {
  return normalized.replace(/ /g, '')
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
  const key = compactTitle(normalizeTitle(guess))
  if (key === '') return { kind: 'none' }

  // 1. Exact spelling of a title or alias.
  const exactIds = new Set<number>()
  for (const entry of entries) {
    if (entry.normalized.some((n) => n !== '' && compactTitle(n) === key)) {
      exactIds.add(entry.id)
    }
  }
  if (exactIds.size === 1) return { kind: 'hit', id: [...exactIds][0], via: 'exact' }
  if (exactIds.size > 1) return { kind: 'none' }

  // 2. Exactly an off-list candidate: never corrected into the list.
  const guessChars = Array.from(key)
  let offListNear = false
  for (const candidate of offList) {
    const c = compactTitle(candidate)
    if (c === '') continue
    if (c === key) return { kind: 'off_list' }
    if (oneEditAlignments(guessChars, Array.from(c)).length > 0) offListNear = true
  }

  // 3. One typo, close to exactly one thing.
  if (offListNear) return { kind: 'none' }
  let near: MatchEntry | null = null
  for (const entry of entries) {
    const isNear = entry.normalized.some(
      (n) => n !== '' && oneEditAlignments(guessChars, Array.from(compactTitle(n))).length > 0,
    )
    if (!isNear) continue
    if (near && near.id !== entry.id) return { kind: 'none' }
    near = entry
  }
  if (!near || !near.fuzzyOk) return { kind: 'none' }
  if (near.normalized.some((n) => n !== '' && isAllowedTypo(guessChars, n))) {
    return { kind: 'hit', id: near.id, via: 'typo' }
  }
  return { kind: 'none' }
}

/**
 * Pairs of list entries within one allowed typo of each other (or with the
 * same spelling once normalized). The content importer sets fuzzyOk=false on
 * both sides of every pair. Titles are returned as given.
 */
export function findFuzzyCollisions(titles: string[]): Array<[string, string]> {
  const normalized = titles.map(normalizeTitle)
  const pairs: Array<[string, string]> = []
  for (let i = 0; i < titles.length; i++) {
    for (let j = i + 1; j < titles.length; j++) {
      if (spellingsCollide(normalized[i], normalized[j])) pairs.push([titles[i], titles[j]])
    }
  }
  return pairs
}

/**
 * Builds MatchEntry values for a list whose fuzzy flags were never computed
 * (the legacy tables): an item is fuzzyOk unless one of its spellings collides
 * with a spelling of another item, as in findFuzzyCollisions.
 */
export function withFuzzyFlags(items: Array<{ id: number; normalized: string[] }>): MatchEntry[] {
  const blocked = new Set<number>()
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[i].id === items[j].id) continue
      const collide = items[i].normalized.some((a) =>
        items[j].normalized.some((b) => spellingsCollide(a, b)),
      )
      if (collide) {
        blocked.add(items[i].id)
        blocked.add(items[j].id)
      }
    }
  }
  return items.map((item) => ({ ...item, fuzzyOk: !blocked.has(item.id) }))
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

/** Where a single edit turns the list spelling (target) into the guess. */
type Edit =
  /** target[i] was typed as `typed`. */
  | { kind: 'sub'; i: number; typed: string }
  /** target[i] and target[i + 1] were typed in the other order. */
  | { kind: 'swap'; i: number }
  /** target[i] was left out. */
  | { kind: 'del'; i: number }
  /** `typed` was added just before target[i] (i may equal target.length). */
  | { kind: 'ins'; i: number; typed: string }

const DIGIT = /\p{N}/u
const SYLLABIC_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

function spellingsCollide(a: string, b: string): boolean {
  const ca = compactTitle(a)
  const cb = compactTitle(b)
  if (ca === '' || cb === '') return false
  if (ca === cb) return true
  return isAllowedTypo(Array.from(ca), b) || isAllowedTypo(Array.from(cb), a)
}

/**
 * Every way to turn `target` into `guess` with exactly one edit (an empty
 * list if it takes zero or more than one). An insertion or deletion next to a
 * repeated letter can sit in several places; all of them are returned.
 */
function oneEditAlignments(guess: string[], target: string[]): Edit[] {
  const g = guess.length
  const t = target.length
  if (Math.abs(g - t) > 1) return []

  if (g === t) {
    const diffs: number[] = []
    for (let i = 0; i < t; i++) {
      if (guess[i] !== target[i]) {
        diffs.push(i)
        if (diffs.length > 2) return []
      }
    }
    if (diffs.length === 1) return [{ kind: 'sub', i: diffs[0], typed: guess[diffs[0]] }]
    if (
      diffs.length === 2 &&
      diffs[1] === diffs[0] + 1 &&
      guess[diffs[0]] === target[diffs[1]] &&
      guess[diffs[1]] === target[diffs[0]]
    ) {
      return [{ kind: 'swap', i: diffs[0] }]
    }
    return []
  }

  const shorter = g < t ? guess : target
  const longer = g < t ? target : guess
  let prefix = 0
  while (prefix < shorter.length && shorter[prefix] === longer[prefix]) prefix++
  let suffix = 0
  while (
    suffix < shorter.length &&
    shorter[shorter.length - 1 - suffix] === longer[longer.length - 1 - suffix]
  ) {
    suffix++
  }
  // Dropping longer[k] gives shorter exactly when k <= prefix and the rest
  // (longer.length - 1 - k characters) is a common suffix.
  const edits: Edit[] = []
  for (let k = Math.max(0, longer.length - 1 - suffix); k <= prefix; k++) {
    edits.push(g > t ? { kind: 'ins', i: k, typed: guess[k] } : { kind: 'del', i: k })
  }
  return edits
}

/** Whether `guess` (compact characters) is one allowed typo from `targetNormalized`. */
function isAllowedTypo(guess: string[], targetNormalized: string): boolean {
  const words = targetNormalized.split(' ').filter((w) => w !== '').map((w) => Array.from(w))
  const target = words.flat()
  // wordAt[k] is the index of the word holding target[k]; starts[w] its first index.
  const wordAt: number[] = []
  const starts: number[] = []
  words.forEach((word, w) => {
    starts.push(wordAt.length)
    for (let n = 0; n < word.length; n++) wordAt.push(w)
  })

  const wordOk = (w: number) =>
    words[w].length >= 6 && !words[w].some((ch) => DIGIT.test(ch) || SYLLABIC_SCRIPT.test(ch))
  const keepsFirstLetter = (k: number) => starts[wordAt[k]] !== k

  return oneEditAlignments(guess, target).some((edit) => {
    switch (edit.kind) {
      case 'sub':
        return !DIGIT.test(edit.typed) && keepsFirstLetter(edit.i) && wordOk(wordAt[edit.i])
      case 'swap':
        // Both letters in one word, neither of them its first.
        return (
          wordAt[edit.i] === wordAt[edit.i + 1] && keepsFirstLetter(edit.i) && wordOk(wordAt[edit.i])
        )
      case 'del':
        return keepsFirstLetter(edit.i) && wordOk(wordAt[edit.i])
      case 'ins': {
        if (DIGIT.test(edit.typed)) return false
        // Added at the very end: it lengthens the last word.
        if (edit.i === target.length) return wordOk(words.length - 1)
        // Added before a word's first letter (including the very start).
        if (!keepsFirstLetter(edit.i)) return false
        return wordOk(wordAt[edit.i])
      }
    }
  })
}
