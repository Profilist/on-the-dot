/**
 * The share text: spoiler-free, so ranks and dots only, never a name.
 */
import { MAX_SCORE, ON_THE_DOT, scoreTitle } from './score'
import { dotName, PEEK_MARK } from './terms'
import type { GuessResult } from '../../supabase/functions/_shared/contracts.ts'

export const SITE_URL = 'https://www.playonthedot.com'

/** Sentence case for the category's name, keeping the rest as written. */
export function categoryTitle(displayName: string): string {
  const text = displayName.trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * e.g.
 *   On the Dot #12 · Most followed Twitch streamers
 *   283/394 · Hot 👀
 *
 *   ⚪⚪⚪⚪⚪⚪⚪🟠⚪⚪
 *   ⚪🔴⚪⚪⚪⚪⚪⚪⚪🎯
 *   #92 #100 #88 ✕
 *
 *   https://www.playonthedot.com
 *
 * The result in the game's own words, 👀 if the player peeked at #100, the
 * last two board rows (#81–#100; 🎯 is a dotted #100), then each guess in
 * the order played: its rank, or ✕ for a miss, a repeat or a timeout.
 * Spoiler-free: never an answer's name.
 */
export function buildShareText(opts: {
  puzzleNo: number
  category: string
  score: number
  guesses: readonly GuessResult[]
  hintUsed?: boolean
}): string {
  const hits = new Set(
    opts.guesses.filter((g) => g.outcome === 'hit' && g.rank !== null).map((g) => g.rank as number),
  )
  const row = (from: number) =>
    Array.from({ length: 10 }, (_, i) => {
      const rank = from + i
      if (!hits.has(rank)) return '⚪'
      if (rank === 100) return '🎯'
      return rank >= ON_THE_DOT ? '🔴' : '🟠'
    }).join('')
  const ranks = opts.guesses.map((g) => (g.outcome === 'hit' && g.rank !== null ? `#${g.rank}` : '✕')).join(' ')

  return [
    `On the ${dotName(opts.puzzleNo)} · ${categoryTitle(opts.category)}`,
    `${opts.score}/${MAX_SCORE} · ${scoreTitle(opts.score, opts.guesses)}${opts.hintUsed ? ` ${PEEK_MARK}` : ''}`,
    '',
    row(81),
    row(91),
    ranks,
    '',
    SITE_URL,
  ].join('\n')
}

export const STEAM_URL = 'https://store.steampowered.com'

/**
 * Splits a source credit around the word "Steam" so it can be linked (Steam's
 * API terms ask for visible credit). Null when the note doesn't mention Steam.
 */
export function splitSteamCredit(note: string): { before: string; steam: string; after: string } | null {
  const m = /\bSteam\b/i.exec(note)
  if (!m) return null
  return { before: note.slice(0, m.index), steam: m[0], after: note.slice(m.index + m[0].length) }
}
