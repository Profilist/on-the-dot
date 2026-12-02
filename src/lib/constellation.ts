/**
 * Your constellation: the board with your dots joined in the order you
 * played them. Four guesses, four stars; the lines between them make a
 * shape no one else drew today. The same picture is the day's badge.
 *
 * Pure geometry on the 10×10 board (lib/score's ranks run left to right,
 * top to bottom, so #100 is bottom right). Drawn by Constellation.tsx on
 * screen and dotCard.ts on the saved image.
 */
import { LIST_SIZE } from '../../supabase/functions/_shared/contracts.ts'

export const BOARD_COLS = 10

/** A badge is earned for any score strictly above this. */
export const BADGE_OVER = 200

export const earnsBadge = (score: number): boolean => score > BADGE_OVER

/** The token's metal, by score: a red token from 350, then gold, yellow and grey rims. */
export type BadgeTier = 'red' | 'gold' | 'yellow' | 'grey'

export function badgeTier(score: number): BadgeTier {
  if (score >= 350) return 'red'
  if (score >= 300) return 'gold'
  if (score >= 250) return 'yellow'
  return 'grey'
}

export interface Star {
  /** Turn played, 0-based. */
  index: number
  rank: number
  /** Board cell, 0-based. */
  col: number
  row: number
  /** The cell's centre, in cells (0–10). */
  x: number
  y: number
}

/** The cell for a rank: #1 top left, #100 bottom right. */
export function cellFor(rank: number): { col: number; row: number } {
  const r = Math.min(LIST_SIZE, Math.max(1, rank)) - 1
  return { col: r % BOARD_COLS, row: Math.floor(r / BOARD_COLS) }
}

/** The hits as stars in the order played; misses leave no star. */
export function constellation(ranks: readonly (number | null)[]): Star[] {
  const stars: Star[] = []
  ranks.forEach((rank, index) => {
    if (rank === null) return
    const { col, row } = cellFor(rank)
    stars.push({ index, rank, col, row, x: col + 0.5, y: row + 0.5 })
  })
  return stars
}

/** The SVG points for the lines between the stars, in cell units. */
export function constellationPoints(stars: readonly Star[]): string {
  return stars.map((s) => `${s.x},${s.y}`).join(' ')
}

export interface BrushOptions {
  samples?: number
  /** How fast the stroke thins to its tip: 1 is a long taper, lower stays thick longer. */
  taper?: number
  /** How much of the stroke the brush takes to settle to full width. */
  entry?: number
}

/**
 * One brush stroke from a to b, as a filled SVG path: the brush lands and
 * swells quickly, then thins all the way to the tip as it lifts, the way a
 * sumi stroke trails off. Width is in the same units as the points.
 */
export function brushStroke(a: { x: number; y: number }, b: { x: number; y: number }, width: number, opts: BrushOptions = {}): string {
  const { samples = 28, taper = 0.85, entry = 0.12 } = opts
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len === 0) return ''
  const ux = dx / len
  const uy = dy / len
  const nx = -uy
  const ny = ux
  const left: string[] = []
  const right: string[] = []
  for (let i = 0; i <= samples; i++) {
    const t = i / samples
    const settle = Math.min(1, t / entry)
    const w = width * (settle * settle * (3 - 2 * settle)) * Math.pow(1 - t, taper)
    const px = a.x + ux * t * len
    const py = a.y + uy * t * len
    left.push(`${(px + (nx * w) / 2).toFixed(3)},${(py + (ny * w) / 2).toFixed(3)}`)
    right.push(`${(px - (nx * w) / 2).toFixed(3)},${(py - (ny * w) / 2).toFixed(3)}`)
  }
  return `M${left.join('L')}L${right.reverse().join('L')}Z`
}

/** A stroke for each step of the constellation, in the order played. */
export function constellationStrokes(stars: readonly Star[], width: number, opts: BrushOptions = {}): string[] {
  const strokes: string[] = []
  for (let i = 1; i < stars.length; i++) strokes.push(brushStroke(stars[i - 1], stars[i], width, opts))
  return strokes
}

/**
 * The constellation fitted to a badge's face: the shape kept, scaled up to
 * fill `extent` of a `size` square and centred, so a tight cluster on the
 * board is as bold a mark as a wide one. The shape is the identity, not its
 * place on the board.
 */
export function fitToFace(stars: readonly Star[], size: number, extent: number): Star[] {
  if (stars.length === 0) return []
  const xs = stars.map((s) => s.x)
  const ys = stars.map((s) => s.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  // Never blow a near-point shape up past the brush's sense; a step is at least a cell.
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 1.5)
  const k = extent / span
  const w = (Math.max(...xs) - minX) * k
  const h = (Math.max(...ys) - minY) * k
  const ox = (size - w) / 2
  const oy = (size - h) / 2
  return stars.map((s) => ({ ...s, x: ox + (s.x - minX) * k, y: oy + (s.y - minY) * k }))
}
