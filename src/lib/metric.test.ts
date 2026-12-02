import { describe, expect, it } from 'vitest'
import { renderAnchorClue } from '../../supabase/functions/_shared/anchor.ts'
import { formatPercent, hitLine, metricText } from './metric'

describe('hitLine', () => {
  it('writes a hit like the anchor clue writes #100', () => {
    const cat = { metricLabel: 'followers', metricFormat: 'compact' as const }
    expect(hitLine(73, 6_800_000, cat)).toBe('#73 · 6.8M followers')
    expect(renderAnchorClue(4_200_000, 'followers', 'compact')).toBe('#100 has 4.2M followers')
  })

  it('handles each format', () => {
    expect(hitLine(5, 2_800_000_000, { metricLabel: 'worldwide gross', metricFormat: 'currency_usd' })).toBe(
      '#5 · $2.8B worldwide gross',
    )
    expect(hitLine(9, 1_234_567, { metricLabel: 'points', metricFormat: 'count' })).toBe('#9 · 1,234,567 points')
    expect(hitLine(40, 1994, { metricLabel: 'release year', metricFormat: 'year' })).toBe('#40 · release year 1994')
    expect(hitLine(40, 1994, { metricLabel: null, metricFormat: 'year' })).toBe('#40 · 1994')
    expect(hitLine(61, 15_360_000, { metricLabel: null, metricFormat: 'compact' })).toBe('#61 · 15.4M')
  })

  it('is just the rank when the list has no number', () => {
    expect(hitLine(73, null, { metricLabel: 'followers', metricFormat: 'compact' })).toBe('#73')
    expect(hitLine(73, 12, { metricLabel: null, metricFormat: 'none' })).toBe('#73')
    expect(metricText(null, { metricLabel: 'x', metricFormat: 'count' })).toBeNull()
  })
})

describe('formatPercent', () => {
  it('keeps one decimal under 10%', () => {
    expect(formatPercent(0)).toBe('0%')
    expect(formatPercent(0.04)).toBe('<0.1%')
    expect(formatPercent(3.25)).toBe('3.3%')
    expect(formatPercent(42.4)).toBe('42%')
    expect(formatPercent(100)).toBe('100%')
  })
})
