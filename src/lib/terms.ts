/**
 * On the Dot's own words. Players repeat these in posts and videos ("I dotted
 * it", "no peek", "off the board"), so every screen and the share text use
 * exactly these, from here. The glossary in docs/daily-mode.md explains them.
 */
export const TERMS = {
  /** Exactly #100. "I dotted it." */
  dotted: 'Dotted',
  /** #90–99, and the game's name. */
  onTheDot: 'On the dot',
  /** Not in the top 100 at all. */
  offTheBoard: 'Off the board',
  /** The low ranks: everyone knows these, so they score little. */
  tooFamous: 'Too famous',
  /** A hit that few of today's players found. */
  rareDot: 'Rare dot',
  /** The #100 clue. Using it is a "peek"; a clean game is a "no peek". */
  peek: 'Peek at #100',
} as const

/** The day's puzzle: "Dot #142". */
export const dotName = (puzzleNo: number) => `Dot #${puzzleNo}`

/** After the score in the share text when the player peeked. */
export const PEEK_MARK = '👀'

/** The one-line pitch: the whole game, and its tension, in a sentence. */
export const PITCH = 'Name the least famous thing that still makes the top 100.'

/** The risk, said short: under the empty guess list and in the rules. */
export const RISK_LINE = 'Go obscure, but stay on the board.'

/** "a" or "an" by how the word sounds, for the few cases spelling gets wrong. */
function article(noun: string): 'a' | 'an' {
  const w = noun.toLowerCase()
  if (/^(uni|use|usu|uti|eu|one|once)/.test(w)) return 'a'
  if (/^(hour|honest|honou?r|heir)/.test(w)) return 'an'
  return /^[aeiou]/.test(w) ? 'an' : 'a'
}

/**
 * The guess field's prompt, in the category's own words: "Name a company…",
 * then "Name another company…". Falls back to a generic prompt when the
 * category has no noun.
 */
export function guessPrompt(itemNoun: string | null | undefined, first: boolean): string {
  const noun = itemNoun?.trim()
  if (!noun) return first ? 'Name something on the list…' : 'Name another…'
  return first ? `Name ${article(noun)} ${noun}…` : `Name another ${noun}…`
}
