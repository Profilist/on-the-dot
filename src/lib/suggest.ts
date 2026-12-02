/**
 * Autocomplete over the day's suggestion pool. It only ever returns names
 * from the pool, which the server mixes and sorts so it never tells which are
 * on the list.
 */

export interface Suggestion {
  name: string
  /** The matched part of `name` (UTF-16 offsets), for bolding; null when it can't be pinned down. */
  match: { start: number; end: number } | null
}

interface Folded {
  text: string
  /** For each character of `text`, the [start, end) of the original character it came from. */
  spans: Array<[number, number]>
}

/**
 * Lowercase, accents off, & as "and", punctuation as spaces, spaces collapsed:
 * "Beyoncé" ~ "beyonce", "Spider-Man" ~ "spider man", "AT&T" ~ "at and t".
 * Keeps a map back to the original so a match can be highlighted.
 */
export function foldForSearch(text: string): Folded {
  const out: string[] = []
  const spans: Array<[number, number]> = []
  let i = 0
  for (const ch of text) {
    const start = i
    i += ch.length
    let folded: string
    if (ch === '&') folded = ' and '
    else {
      folded = ch
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/ß/g, 'ss')
        .replace(/[æ]/g, 'ae')
        .replace(/[œ]/g, 'oe')
        .replace(/[ø]/g, 'o')
        .replace(/[ł]/g, 'l')
        .replace(/[^\p{L}\p{M}\p{N}]/gu, ' ')
    }
    for (const c of folded) {
      // Collapse runs of spaces and drop leading ones.
      if (c === ' ' && (out.length === 0 || out[out.length - 1] === ' ')) continue
      out.push(c)
      spans.push([start, i])
    }
  }
  while (out.length > 0 && out[out.length - 1] === ' ') {
    out.pop()
    spans.pop()
  }
  return { text: out.join(''), spans }
}

const compact = (s: string) => s.replace(/ /g, '')

/** Tier of a match: 0 the whole name starts with the query, 1 a later word does. */
function matchName(query: string, name: string): { tier: number; match: Suggestion['match'] } | null {
  const f = foldForSearch(name)
  const toRange = (at: number): Suggestion['match'] => ({
    start: f.spans[at][0],
    end: f.spans[at + query.length - 1][1],
  })
  if (f.text.startsWith(query)) return { tier: 0, match: toRange(0) }
  // "spiderman" for "Spider-Man": the same name without the spaces.
  if (compact(f.text).startsWith(compact(query))) return { tier: 0, match: null }
  const at = f.text.indexOf(' ' + query)
  return at === -1 ? null : { tier: 1, match: toRange(at + 1) }
}

/**
 * The best few names for what has been typed: names that start with it first,
 * then names with a word that starts with it; shorter (closer to done) first,
 * then A–Z. `exclude` drops names already guessed (compared folded).
 */
export function suggest(
  query: string,
  pool: readonly string[],
  opts: { limit?: number; exclude?: Iterable<string> } = {},
): Suggestion[] {
  const q = foldForSearch(query).text
  if (q === '') return []
  const limit = opts.limit ?? 6
  const excluded = new Set<string>()
  for (const name of opts.exclude ?? []) excluded.add(compact(foldForSearch(name).text))

  const found: Array<Suggestion & { tier: number; key: string }> = []
  for (const name of pool) {
    const m = matchName(q, name)
    if (!m) continue
    const key = compact(foldForSearch(name).text)
    if (excluded.has(key)) continue
    found.push({ name, match: m.match, tier: m.tier, key })
  }
  found.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.key.length - b.key.length ||
      a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
  )
  return found.slice(0, limit).map(({ name, match }) => ({ name, match }))
}
