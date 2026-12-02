import { describe, expect, it } from 'vitest'
import { closingChord, noteHz, stepForRank } from './sfx'

describe('the board as a scale', () => {
  it('gives each row one step, and #100 the top', () => {
    expect(stepForRank(1)).toBe(0)
    expect(stepForRank(10)).toBe(0)
    expect(stepForRank(11)).toBe(1)
    expect(stepForRank(90)).toBe(8)
    expect(stepForRank(91)).toBe(9)
    expect(stepForRank(99)).toBe(9)
    expect(stepForRank(100)).toBe(10)
  })

  it('rises with rank, so closer always sounds higher', () => {
    let last = 0
    for (let rank = 1; rank <= 100; rank++) {
      const hz = noteHz(stepForRank(rank))
      expect(hz).toBeGreaterThanOrEqual(last)
      last = hz
    }
  })

  it('stays where phone speakers can play it, two octaves from G4 to G6', () => {
    expect(noteHz(0)).toBeCloseTo(392, 0)
    expect(noteHz(5)).toBeCloseTo(784, 0)
    expect(noteHz(10)).toBeCloseTo(1568, 0)
  })
})

describe('closingChord', () => {
  const hit = (rank: number) => ({ outcome: 'hit' as const, rank })
  const miss = { outcome: 'miss' as const, rank: null }
  it('is brightest for a dotted #100, plainest for a rough day', () => {
    expect(closingChord(150, [hit(100), hit(30), miss, miss])).toEqual([5, 7, 8, 10])
    expect(closingChord(370, [hit(95), hit(93), hit(91), hit(91)])).toEqual([5, 7, 10])
    expect(closingChord(220, [hit(60), hit(55), hit(60), hit(45)])).toEqual([3, 5])
    expect(closingChord(12, [hit(3), hit(9), miss, miss])).toEqual([0])
  })
})
