/**
 * Your Dots: every day's mark, kept on this device, so the results page can
 * show the collection growing one a day. The server has no history yet (and
 * no accounts), so this is the only record; it holds just enough to redraw
 * each glyph.
 */
import type { GuessResult } from '../../supabase/functions/_shared/contracts.ts'
import { hitRank } from './score'

const KEY = 'otd-dots'
const KEEP = 90

export interface SavedDot {
  puzzleNo: number
  /** YYYY-MM-DD, the New York date. */
  puzzleDate: string
  category: string
  score: number
  /** One per guess in the order played; null for a miss, a repeat or a timeout. */
  ranks: Array<number | null>
  hintUsed: boolean
}

export function toSavedDot(opts: {
  puzzleNo: number
  puzzleDate: string
  category: string
  score: number
  guesses: readonly Pick<GuessResult, 'outcome' | 'rank'>[]
  hintUsed: boolean
}): SavedDot {
  return {
    puzzleNo: opts.puzzleNo,
    puzzleDate: opts.puzzleDate,
    category: opts.category,
    score: opts.score,
    ranks: opts.guesses.map(hitRank),
    hintUsed: opts.hintUsed,
  }
}

function read(storage: Pick<Storage, 'getItem'>): SavedDot[] {
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isSavedDot)
  } catch {
    return []
  }
}

function isSavedDot(x: unknown): x is SavedDot {
  if (!x || typeof x !== 'object') return false
  const d = x as Record<string, unknown>
  return (
    typeof d.puzzleNo === 'number' &&
    typeof d.puzzleDate === 'string' &&
    typeof d.category === 'string' &&
    typeof d.score === 'number' &&
    Array.isArray(d.ranks) &&
    d.ranks.every((r) => r === null || typeof r === 'number')
  )
}

/** Every Dot kept here, oldest first. */
export function loadDots(storage: Pick<Storage, 'getItem'> | null = safeStorage()): SavedDot[] {
  if (!storage) return []
  return read(storage).sort((a, b) => a.puzzleNo - b.puzzleNo)
}

/** Keeps a day's Dot; a day already kept is replaced. Returns the collection, oldest first. */
export function rememberDot(dot: SavedDot, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): SavedDot[] {
  if (!storage) return [dot]
  const kept = read(storage).filter((d) => d.puzzleNo !== dot.puzzleNo)
  kept.push(dot)
  kept.sort((a, b) => a.puzzleNo - b.puzzleNo)
  const next = kept.slice(-KEEP)
  try {
    storage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* private mode or full: shown this once, not kept */
  }
  return next
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
