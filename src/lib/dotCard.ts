/**
 * Your constellation as a picture: the board with your dots joined, the
 * score and the day on one white card (1080×1350, the portrait size feeds
 * and stories take), drawn on a canvas from the same geometry as the screen
 * (lib/constellation.ts). Shared with the system sheet on a phone, saved as a
 * PNG elsewhere.
 */
import { BOARD_COLS, cellFor, constellation, constellationStrokes } from './constellation'
import { heatColor, isOnTheDot, MAX_SCORE, ON_THE_DOT } from './score'

export interface DotCardOptions {
  puzzleNo: number
  /** "Dec 2, 2026" */
  dateLabel: string
  category: string
  score: number
  /** "Too famous", "On the dot"… */
  title: string
  hintUsed: boolean
  /** One per guess in the order played; null for a miss. */
  ranks: readonly (number | null)[]
}

const W = 1080
const H = 1350

/** The theme's colours, read from the page so the card matches the screen. */
function palette() {
  const css = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  return {
    paper: read('--color-paper', '#ffffff'),
    ink: read('--color-ink', '#121212'),
    mute: read('--color-mute', '#6e6e6e'),
    faint: read('--color-faint', '#d3d6da'),
    dot: read('--color-dot', '#ff2c2c'),
  }
}

/**
 * heatColor() answers in CSS (var() and color-mix()), which a canvas can't
 * take: resolve it by drawing it on the page for a moment, which also mixes
 * the colour exactly as the screen does.
 */
function resolveColor(css: string): string {
  const probe = document.createElement('span')
  probe.style.color = css
  probe.style.position = 'absolute'
  probe.style.visibility = 'hidden'
  document.body.appendChild(probe)
  const out = getComputedStyle(probe).color
  probe.remove()
  return out
}

const MONO = '"Share Tech Mono", ui-monospace, monospace'
const SANS = '"Libre Franklin", "Helvetica Neue", Arial, sans-serif'

async function readyFonts(): Promise<void> {
  if (!document.fonts?.load) return
  try {
    await Promise.all([
      document.fonts.load(`400 40px ${MONO}`),
      document.fonts.load(`800 48px ${SANS}`),
      document.fonts.load(`500 30px ${SANS}`),
    ])
  } catch {
    /* fall back to the system face */
  }
}

/** Warm the faces up early, so a tap on Save isn't held up by a font download. */
export function preloadDotCard(): void {
  void readyFonts()
  void logoImage().catch(() => null)
}

let logoPromise: Promise<HTMLImageElement> | null = null
function logoImage(): Promise<HTMLImageElement> {
  logoPromise ??= new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('logo'))
    img.src = '/logo.svg'
  })
  return logoPromise
}

/** Draws the card and hands back its PNG. */
export async function renderDotCard(opts: DotCardOptions): Promise<Blob> {
  await readyFonts()
  const logo = await logoImage().catch(() => null)
  const p = palette()
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')

  ctx.fillStyle = p.paper
  ctx.fillRect(0, 0, W, H)

  // Top: the mark on the left, the day on the right.
  const margin = 72
  if (logo) {
    const h = 40
    ctx.drawImage(logo, margin, margin, (logo.width / logo.height) * h, h)
  }
  ctx.fillStyle = p.mute
  ctx.font = `400 26px ${MONO}`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillText(`DOT #${opts.puzzleNo}  ·  ${opts.dateLabel.toUpperCase()}`, W - margin, margin + 20)

  drawBoard(ctx, opts.ranks, p, { x: 190, y: 200, size: 700 })

  // The score, the day's word, the list.
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 150px ${MONO}`
  const score = String(opts.score)
  const scoreW = ctx.measureText(score).width
  ctx.font = `400 54px ${MONO}`
  const outOf = `/${MAX_SCORE}`
  const outOfW = ctx.measureText(outOf).width
  const left = W / 2 - (scoreW + 10 + outOfW) / 2
  ctx.textAlign = 'left'
  ctx.fillStyle = p.ink
  ctx.font = `400 150px ${MONO}`
  ctx.fillText(score, left, 1085)
  ctx.font = `400 54px ${MONO}`
  ctx.fillStyle = p.mute
  ctx.fillText(outOf, left + scoreW + 10, 1085)

  ctx.textAlign = 'center'
  ctx.fillStyle = p.ink
  ctx.font = `800 46px ${SANS}`
  const titleW = ctx.measureText(opts.title).width
  if (opts.hintUsed) {
    ctx.fillText(opts.title, W / 2, 1150)
  } else {
    // "No hint", small and tracked, after the word.
    ctx.font = `600 20px ${SANS}`
    const tag = 'No hint'
    const tagW = ctx.measureText(tag).width + tag.length * 2
    const start = W / 2 - (titleW + 22 + tagW) / 2
    ctx.textAlign = 'left'
    ctx.font = `800 46px ${SANS}`
    ctx.fillText(opts.title, start, 1150)
    ctx.font = `600 20px ${SANS}`
    ctx.fillStyle = p.mute
    ctx.letterSpacing = '2px'
    ctx.fillText(tag, start + titleW + 22, 1148)
    ctx.letterSpacing = '0px'
    ctx.textAlign = 'center'
  }

  ctx.fillStyle = p.mute
  ctx.font = `500 30px ${SANS}`
  ctx.fillText(opts.category, W / 2, 1202)

  ctx.font = `400 26px ${MONO}`
  ctx.fillText('playonthedot.com', W / 2, H - 60)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'))
}

/** The 100-dot board with the constellation on it, in a square at (x, y). */
function drawBoard(ctx: CanvasRenderingContext2D, ranks: readonly (number | null)[], p: ReturnType<typeof palette>, at: { x: number; y: number; size: number }) {
  const cell = at.size / BOARD_COLS
  const X = (cx: number) => at.x + cx * cell
  const Y = (cy: number) => at.y + cy * cell
  const stars = constellation(ranks)
  const starAt = new Map(stars.map((s) => [s.rank, s]))

  // Empty dots; the on-the-dot row in a pale red, #100 as the target.
  for (let rank = 1; rank <= BOARD_COLS * BOARD_COLS; rank++) {
    if (starAt.has(rank)) continue
    const { col, row } = cellFor(rank)
    const x = X(col + 0.5)
    const y = Y(row + 0.5)
    if (rank === 100) {
      ctx.strokeStyle = p.dot
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(x, y, cell * 0.28, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = p.dot
      ctx.beginPath()
      ctx.arc(x, y, cell * 0.085, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.fillStyle = rank >= ON_THE_DOT ? resolveColor('color-mix(in oklab, var(--color-dot) 40%, white)') : p.faint
    ctx.beginPath()
    ctx.arc(x, y, cell * 0.08, 0, Math.PI * 2)
    ctx.fill()
  }

  // The strokes, in cell units then scaled onto the card.
  if (stars.length > 1) {
    ctx.save()
    ctx.globalAlpha = 0.88
    ctx.fillStyle = p.ink
    ctx.translate(at.x, at.y)
    ctx.scale(cell, cell)
    for (const d of constellationStrokes(stars, 0.17)) ctx.fill(new Path2D(d))
    ctx.restore()
  }

  // The stars.
  for (const s of stars) {
    const x = X(s.x)
    const y = Y(s.y)
    if (isOnTheDot(s.rank)) {
      ctx.fillStyle = p.paper
      ctx.beginPath()
      ctx.arc(x, y, cell * 0.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = p.dot
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x, y, cell * 0.4, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = resolveColor(heatColor(s.rank))
    ctx.beginPath()
    ctx.arc(x, y, cell * 0.3, 0, Math.PI * 2)
    ctx.fill()
  }
}

/**
 * Hands the card to the system share sheet on a phone that has one taking
 * files, otherwise saves the PNG. Call it from a tap: share sheets only open
 * on a user's gesture.
 */
export async function saveDotCard(opts: DotCardOptions): Promise<'shared' | 'saved'> {
  const blob = await renderDotCard(opts)
  const file = new File([blob], `on-the-dot-${opts.puzzleNo}.png`, { type: 'image/png' })
  // On a phone the sheet goes straight to stories and messages; on a desktop a file in Downloads is more use.
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (touch && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: `On the Dot #${opts.puzzleNo}` })
    return 'shared'
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'saved'
}
