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
  /** Asks for the #100 clue. Using it is a "peek"; a clean game is a "no peek". */
  peek: 'Want a hint?',
} as const

/** The day's puzzle: "Dot #142". */
export const dotName = (puzzleNo: number) => `Dot #${puzzleNo}`

/** After the score in the share text when the player peeked. */
export const PEEK_MARK = '👀'

/** The one-line pitch: the whole game, and its tension, in a sentence. */
export const PITCH = 'Name the least famous thing that still makes the top 100.'

/** The risk, said short: under the empty guess list and in the rules. */
export const RISK_LINE = 'Go obscure, but stay on the board.'
