/**
 * The share text: spoiler-free, so ranks and dots only, never a name.
 */
import { MAX_SCORE, ON_THE_DOT } from './score'
import type { GuessResult } from '../../supabase/functions/_shared/contracts.ts'

export const SITE_URL = 'https://www.playonthedot.com'

/** Sentence case for the category's name, keeping the rest as written. */
export function categoryTitle(displayName: string): string {
  const text = displayName.trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * e.g.
 *   on the dot #12 · Most followed Twitch streamers
 *   183 / 394 💡
 *
 *   ⚪⚪⚪⚪⚪⚪⚪🟠⚪⚪
 *   ⚪🔴⚪⚪⚪⚪⚪⚪⚪⚪
 *   #88 #92 ✕ ✕
 *
 *   https://www.playonthedot.com
 *
 * The last two board rows (#81–#100), then each guess in the order played:
 * its rank, or ✕ for a miss, a repeat or a timeout. 💡 after the score means
 * the hint was used.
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
      return rank >= ON_THE_DOT ? '🔴' : '🟠'
    }).join('')
  const ranks = opts.guesses.map((g) => (g.outcome === 'hit' && g.rank !== null ? `#${g.rank}` : '✕')).join(' ')

  return [
    `on the dot #${opts.puzzleNo} · ${categoryTitle(opts.category)}`,
    `${opts.score} / ${MAX_SCORE}${opts.hintUsed ? ' 💡' : ''}`,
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
