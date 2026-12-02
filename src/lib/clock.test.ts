import { describe, expect, it } from 'vitest'
import { clockOffsetMs, formatCountdown, msUntil, puzzleDateLabel, secondsShown, serverNowMs } from './clock'

describe('clockOffsetMs', () => {
  it('is zero when the clocks agree', () => {
    const t = Date.parse('2026-12-01T12:00:00.000Z')
    expect(clockOffsetMs('2026-12-01T12:00:00.100Z', t, t + 200)).toBe(0)
  })

  it('measures a server clock running ahead, against the middle of the round trip', () => {
    const sent = Date.parse('2026-12-01T12:00:00.000Z')
    // Server stamped 5s ahead of the midpoint (sent + 100ms).
    expect(clockOffsetMs('2026-12-01T12:00:05.100Z', sent, sent + 200)).toBe(5000)
  })

  it('measures a server clock running behind', () => {
    const sent = Date.parse('2026-12-01T12:00:10.000Z')
    expect(clockOffsetMs('2026-12-01T12:00:07.000Z', sent, sent)).toBe(-3000)
  })

  it('ignores an unreadable timestamp', () => {
    expect(clockOffsetMs('not a date', 1, 2)).toBe(0)
  })
})

describe('msUntil', () => {
  const deadline = '2026-12-01T12:00:30.000Z'
  const serverStart = Date.parse('2026-12-01T12:00:00.000Z')

  it('counts down on the server clock', () => {
    expect(msUntil(deadline, 0, serverStart)).toBe(30_000)
  })

  it('corrects for a fast local clock', () => {
    // Our clock is 4s ahead of the server's: offset -4000.
    const local = serverStart + 4000
    expect(msUntil(deadline, -4000, local)).toBe(30_000)
    // Uncorrected, we'd show 4 seconds too few.
    expect(msUntil(deadline, 0, local)).toBe(26_000)
  })

  it('corrects for a slow local clock', () => {
    const local = serverStart - 90_000
    expect(msUntil(deadline, 90_000, local)).toBe(30_000)
  })

  it('never goes below zero', () => {
    expect(msUntil(deadline, 0, serverStart + 60_000)).toBe(0)
  })

  it('is null with no deadline (untimed or finished)', () => {
    expect(msUntil(null, 0, serverStart)).toBeNull()
  })

  it('serverNowMs adds the offset', () => {
    expect(serverNowMs(250, 1000)).toBe(1250)
  })
})

describe('secondsShown', () => {
  it('rounds up so the last second is visible until the end', () => {
    expect(secondsShown(30_000)).toBe(30)
    expect(secondsShown(29_001)).toBe(30)
    expect(secondsShown(1)).toBe(1)
    expect(secondsShown(0)).toBe(0)
  })
})

describe('formatCountdown', () => {
  it('shows hours, minutes and seconds', () => {
    expect(formatCountdown((4 * 3600 + 5 * 60 + 9) * 1000)).toBe('4:05:09')
  })
  it('drops the hours under an hour', () => {
    expect(formatCountdown((5 * 60 + 9) * 1000)).toBe('5:09')
    expect(formatCountdown(9_999)).toBe('0:09')
  })
  it('stops at zero', () => {
    expect(formatCountdown(-5000)).toBe('0:00')
  })
})

describe('puzzleDateLabel', () => {
  it('reads the New York date as written, whatever the viewer zone', () => {
    expect(puzzleDateLabel('2026-12-01', 'long')).toBe('Tuesday, December 1')
    expect(puzzleDateLabel('2026-12-01', 'short')).toBe('Dec 1')
  })
})
