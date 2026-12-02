import { describe, expect, it } from 'vitest'
import { computeStreak } from './streak.ts'

describe('computeStreak', () => {
  it('nothing played', () => {
    expect(computeStreak([], 10)).toEqual({ current: 0, best: 0 })
  })
  it('counts back from today', () => {
    expect(computeStreak([7, 8, 9, 10], 10)).toEqual({ current: 4, best: 4 })
  })
  it('is still alive if yesterday was played', () => {
    expect(computeStreak([8, 9], 10)).toEqual({ current: 2, best: 2 })
  })
  it('is broken by a missed day', () => {
    expect(computeStreak([5, 6, 7, 8], 10)).toEqual({ current: 0, best: 4 })
    expect(computeStreak([1, 2, 3, 5, 6], 6)).toEqual({ current: 2, best: 3 })
  })
  it('ignores order, duplicates and future puzzles', () => {
    expect(computeStreak([10, 9, 9, 11], 10)).toEqual({ current: 2, best: 2 })
  })
})
