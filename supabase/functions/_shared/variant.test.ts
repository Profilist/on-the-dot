import { describe, expect, it } from 'vitest'
import { assignVariant, parseTimerExperiment, stableHash } from './variant.ts'

describe('stableHash', () => {
  it('is FNV-1a 32-bit', () => {
    expect(stableHash('')).toBe(0x811c9dc5)
    expect(stableHash('a')).toBe(0xe40c292c)
    expect(stableHash('foobar')).toBe(0xbf9cf968)
  })
})

describe('assignVariant', () => {
  it('is stable for an id', () => {
    const id = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
    expect(assignVariant(id, 'split')).toBe(assignVariant(id, 'split'))
  })
  it('splits roughly in half', () => {
    let timed = 0
    for (let i = 0; i < 2000; i++) if (assignVariant(`player-${i}`, 'split') === 'timed') timed++
    expect(timed).toBeGreaterThan(900)
    expect(timed).toBeLessThan(1100)
  })
  it('can be forced', () => {
    expect(assignVariant('x', 'timed')).toBe('timed')
    expect(assignVariant('x', 'untimed')).toBe('untimed')
  })
})

describe('parseTimerExperiment', () => {
  it('defaults to split', () => {
    expect(parseTimerExperiment(undefined)).toBe('split')
    expect(parseTimerExperiment('')).toBe('split')
    expect(parseTimerExperiment('bogus')).toBe('split')
    expect(parseTimerExperiment(' Timed ')).toBe('timed')
    expect(parseTimerExperiment('untimed')).toBe('untimed')
  })
})
