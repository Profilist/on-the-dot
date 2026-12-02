import { describe, expect, it } from 'vitest'
import { badgeTier, brushStroke, cellFor, constellation, constellationPoints, constellationStrokes, earnsBadge, fitToFace } from './constellation'
import { loadDots, rememberDot, toSavedDot } from './dots'

const hit = (rank: number) => ({ outcome: 'hit' as const, rank })
const miss = () => ({ outcome: 'miss' as const, rank: null })

describe('cellFor', () => {
  it('runs left to right, top to bottom, with #100 bottom right', () => {
    expect(cellFor(1)).toEqual({ col: 0, row: 0 })
    expect(cellFor(10)).toEqual({ col: 9, row: 0 })
    expect(cellFor(11)).toEqual({ col: 0, row: 1 })
    expect(cellFor(100)).toEqual({ col: 9, row: 9 })
  })

  it('clamps ranks outside the list', () => {
    expect(cellFor(0)).toEqual({ col: 0, row: 0 })
    expect(cellFor(140)).toEqual({ col: 9, row: 9 })
  })
})

describe('constellation', () => {
  it('joins the hits in the order played and skips misses', () => {
    const stars = constellation([88, null, 66, 4])
    expect(stars.map((s) => s.index)).toEqual([0, 2, 3])
    expect(stars[0]).toMatchObject({ rank: 88, col: 7, row: 8, x: 7.5, y: 8.5 })
    expect(constellationPoints(stars)).toBe('7.5,8.5 5.5,6.5 3.5,0.5')
  })

  it('is empty for a game with no hits', () => {
    expect(constellation([null, null])).toEqual([])
    expect(constellationPoints([])).toBe('')
  })
})

describe('brushStroke', () => {
  it('is a closed shape from a to b, widest early and pointed at the tip', () => {
    const d = brushStroke({ x: 0, y: 0 }, { x: 10, y: 0 }, 1, { samples: 10 })
    expect(d.startsWith('M')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
    const pts = d.slice(1, -1).split('L').map((p) => p.split(',').map(Number))
    // 11 samples a side.
    expect(pts).toHaveLength(22)
    const ys = pts.slice(0, 11).map(([, y]) => y)
    expect(Math.max(...ys)).toBeGreaterThan(0.3)
    // The tip closes to a point at b.
    expect(pts[10]).toEqual([10, 0])
  })

  it('draws nothing for a zero-length step and one stroke per step', () => {
    expect(brushStroke({ x: 1, y: 1 }, { x: 1, y: 1 }, 1)).toBe('')
    expect(constellationStrokes(constellation([88, null, 66, 4]), 0.1)).toHaveLength(2)
    expect(constellationStrokes(constellation([88]), 0.1)).toHaveLength(0)
  })
})

describe('fitToFace', () => {
  it('scales the shape to the extent and centres it', () => {
    const fitted = fitToFace(constellation([1, 10, 100]), 10, 6)
    const xs = fitted.map((s) => s.x)
    const ys = fitted.map((s) => s.y)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6)
    expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(5)
    expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(5)
  })

  it('keeps a tight cluster within reason', () => {
    const fitted = fitToFace(constellation([98, 99]), 10, 6)
    expect(fitted[1].x - fitted[0].x).toBeCloseTo(4) // one cell over a 1.5-cell floor
  })
})

describe('badges', () => {
  it('are earned strictly above 200', () => {
    expect(earnsBadge(200)).toBe(false)
    expect(earnsBadge(201)).toBe(true)
  })

  it('are red from 350, then gold, yellow and grey', () => {
    expect(badgeTier(394)).toBe('red')
    expect(badgeTier(350)).toBe('red')
    expect(badgeTier(349)).toBe('gold')
    expect(badgeTier(300)).toBe('gold')
    expect(badgeTier(299)).toBe('yellow')
    expect(badgeTier(250)).toBe('yellow')
    expect(badgeTier(249)).toBe('grey')
  })
})

describe('your Dots', () => {
  const memory = () => {
    const map = new Map<string, string>()
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) }
  }

  it('keeps one Dot a day and lists them oldest first', () => {
    const store = memory()
    const base = { puzzleDate: '2026-12-02', category: 'x', hintUsed: false }
    rememberDot(toSavedDot({ ...base, puzzleNo: 3, score: 10, guesses: [hit(5), miss()] }), store)
    rememberDot(toSavedDot({ ...base, puzzleNo: 1, score: 20, guesses: [hit(20)] }), store)
    // Playing the same day again (another tab) replaces, never doubles.
    rememberDot(toSavedDot({ ...base, puzzleNo: 3, score: 12, guesses: [hit(7), miss()] }), store)
    const dots = loadDots(store)
    expect(dots.map((d) => d.puzzleNo)).toEqual([1, 3])
    expect(dots[1].ranks).toEqual([7, null])
    expect(dots[1].score).toBe(12)
  })

  it('ignores junk in storage', () => {
    const store = memory()
    store.setItem('otd-dots', '{"not":"a list"}')
    expect(loadDots(store)).toEqual([])
  })
})
