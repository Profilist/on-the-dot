import { describe, expect, it } from 'vitest'
import { FALLBACK_ANCHOR_CLUE, formatMetric, pickAnchorItem, renderAnchorClue, resolveAnchorClue } from './anchor.ts'

describe('formatMetric', () => {
  it('compact', () => {
    expect(formatMetric(4_213_000, 'compact')).toBe('4.2M')
    expect(formatMetric(12_500_000, 'compact')).toBe('12.5M')
    expect(formatMetric(1_234, 'compact')).toBe('1.2K')
    expect(formatMetric(999, 'compact')).toBe('999')
    expect(formatMetric(999_950, 'compact')).toBe('1M')
    expect(formatMetric(2_847_000_000, 'compact')).toBe('2.8B')
  })
  it('currency_usd', () => {
    expect(formatMetric(2_847_000_000, 'currency_usd')).toBe('$2.8B')
    expect(formatMetric(950_000, 'currency_usd')).toBe('$950K')
  })
  it('count', () => {
    expect(formatMetric(1_234_567, 'count')).toBe('1,234,567')
    expect(formatMetric(12.345, 'count')).toBe('12.35')
  })
  it('year', () => {
    expect(formatMetric(1994, 'year')).toBe('1994')
  })
  it('nothing to format', () => {
    expect(formatMetric(4_200_000, 'none')).toBeNull()
    expect(formatMetric(null, 'compact')).toBeNull()
    expect(formatMetric(Number.NaN, 'compact')).toBeNull()
  })
})

describe('renderAnchorClue', () => {
  it('number and label', () => {
    expect(renderAnchorClue(4_200_000, 'followers', 'compact')).toBe('#100 has 4.2M followers')
    expect(renderAnchorClue(1_100_000_000, 'worldwide gross', 'currency_usd')).toBe('#100 has $1.1B worldwide gross')
    expect(renderAnchorClue(52_311, 'subscribers', 'count')).toBe('#100 has 52,311 subscribers')
  })
  it('no label', () => {
    expect(renderAnchorClue(4_200_000, null, 'compact')).toBe('#100 has 4.2M')
    expect(renderAnchorClue(4_200_000, '  ', 'compact')).toBe('#100 has 4.2M')
  })
  it('year', () => {
    expect(renderAnchorClue(1994, 'release year', 'year')).toBe("#100's release year is 1994")
    expect(renderAnchorClue(1994, null, 'year')).toBe('#100 is from 1994')
  })
  it('null when there is no number', () => {
    expect(renderAnchorClue(null, 'followers', 'compact')).toBeNull()
    expect(renderAnchorClue(5, 'followers', 'none')).toBeNull()
  })
})

describe('pickAnchorItem', () => {
  it('takes the lowest-placed item', () => {
    const items = [
      { rank: 1, metricValue: 9 },
      { rank: 100, metricValue: 2 },
      { rank: 99, metricValue: 3 },
    ]
    expect(pickAnchorItem(items)).toBe(items[1])
  })
  it('with ties at 100, any #100, preferring one with a number', () => {
    const items = [
      { rank: 100, metricValue: null },
      { rank: 100, metricValue: 7 },
      { rank: 98, metricValue: 8 },
    ]
    expect(pickAnchorItem(items)).toBe(items[1])
  })
  it('empty list', () => {
    expect(pickAnchorItem([])).toBeNull()
  })
})

describe('resolveAnchorClue', () => {
  const base = {
    puzzleClue: null,
    snapshotClue: null,
    items: [{ rank: 1, metricValue: 9e6 }, { rank: 100, metricValue: 4.2e6 }],
    metricLabel: 'followers',
    metricFormat: 'compact' as const,
  }
  it('daily override first', () => {
    expect(resolveAnchorClue({ ...base, puzzleClue: 'daily', snapshotClue: 'snap' })).toBe('daily')
  })
  it('then the snapshot clue', () => {
    expect(resolveAnchorClue({ ...base, puzzleClue: ' ', snapshotClue: 'snap' })).toBe('snap')
  })
  it('then rendered from #100', () => {
    expect(resolveAnchorClue(base)).toBe('#100 has 4.2M followers')
  })
  it('then a generic fallback', () => {
    expect(resolveAnchorClue({ ...base, metricFormat: 'none' })).toBe(FALLBACK_ANCHOR_CLUE)
  })
})
