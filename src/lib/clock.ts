/**
 * Time as the server keeps it. The server holds the clock; the browser only
 * shows it, corrected for the difference between the two machines' clocks.
 */
import { RESET_TIME_ZONE } from '../../supabase/functions/_shared/contracts.ts'

/**
 * How far the server's clock is ahead of ours (ms; negative when behind).
 * `serverNow` was stamped somewhere between sending and receiving, so take the
 * midpoint of the round trip as the local instant it corresponds to.
 */
export function clockOffsetMs(serverNow: string, sentAt: number, receivedAt: number): number {
  const server = Date.parse(serverNow)
  if (!Number.isFinite(server)) return 0
  return Math.round(server - (sentAt + receivedAt) / 2)
}

/** Now on the server's clock, as best we can tell. */
export function serverNowMs(offsetMs: number, localNow = Date.now()): number {
  return localNow + offsetMs
}

/** Milliseconds left until `deadline` (ISO), never negative. Null without a deadline. */
export function msUntil(deadline: string | null, offsetMs: number, localNow = Date.now()): number | null {
  if (deadline === null) return null
  const at = Date.parse(deadline)
  if (!Number.isFinite(at)) return null
  return Math.max(0, at - serverNowMs(offsetMs, localNow))
}

/** Whole seconds shown on a per-guess clock: rounds up, so "1" shows until the very end. */
export function secondsShown(ms: number): number {
  return Math.max(0, Math.ceil(ms / 1000))
}

/** A countdown to the next puzzle: "4:05:09", or "5:09" under an hour. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/**
 * The puzzle's date for display ('dated' adds the year, for the Dot's caption). `puzzleDate` is a New York calendar date
 * (YYYY-MM-DD), so it is read as that date, not shifted into the viewer's zone.
 */
export function puzzleDateLabel(puzzleDate: string, style: 'long' | 'short' | 'dated'): string {
  const [y, m, d] = puzzleDate.split('-').map(Number)
  if (!y || !m || !d) return puzzleDate
  const date = new Date(Date.UTC(y, m - 1, d, 12))
  return date.toLocaleDateString(
    'en-US',
    style === 'long'
      ? { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }
      : style === 'dated'
        ? { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }
        : { month: 'short', day: 'numeric', timeZone: 'UTC' },
  )
}

/** "Nov 30, 2026" for the results' "as of" line, read on the puzzle's clock. */
export function asOfLabel(asOf: string): string {
  const at = Date.parse(asOf)
  if (!Number.isFinite(at)) return asOf
  return new Date(at).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: RESET_TIME_ZONE,
  })
}
