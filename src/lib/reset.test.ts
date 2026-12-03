import { describe, expect, it } from 'vitest'
import { RESET_TIME_ZONE, RESET_LOCAL_TIME } from '../../supabase/functions/_shared/contracts.ts'
import { mockPuzzle } from './dailyApi.mock'

/**
 * The puzzle day turns at 11:59 PM in Toronto, in summer and in winter alike.
 * The boundary itself is decided by puzzle_date_for() in SQL, which cannot be
 * reached from here; mockPuzzle mirrors it with the same named zone, so this
 * pins the rule the two of them share.
 */
describe('the daily reset', () => {
  it('is 11:59 PM, named by city rather than offset', () => {
    expect(RESET_TIME_ZONE).toBe('America/Toronto')
    expect(RESET_LOCAL_TIME).toBe('23:59')
  })

  const toronto = (at: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      hourCycle: 'h23',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(at))

  it('ends the day at 11:59 PM Toronto in EDT, which is 03:59 UTC', () => {
    // Mid-July: Toronto is on EDT (UTC-4).
    const { puzzleDate, endsAt } = mockPuzzle(new Date('2027-07-15T18:00:00Z'))
    expect(puzzleDate).toBe('2027-07-15')
    expect(endsAt).toBe('2027-07-16T03:59:00.000Z')
    expect(toronto(endsAt)).toContain('23:59')
  })

  it('ends the day at 11:59 PM Toronto in EST, which is 04:59 UTC', () => {
    // Mid-January: Toronto is on EST (UTC-5).
    const { puzzleDate, endsAt } = mockPuzzle(new Date('2027-01-15T18:00:00Z'))
    expect(puzzleDate).toBe('2027-01-15')
    expect(endsAt).toBe('2027-01-16T04:59:00.000Z')
    expect(toronto(endsAt)).toContain('23:59')
  })

  it('turns over at 11:59 PM, not midnight', () => {
    // 23:58 EST is still today; 23:59 is already tomorrow.
    expect(mockPuzzle(new Date('2027-01-15T04:58:00Z')).puzzleDate).toBe('2027-01-14')
    expect(mockPuzzle(new Date('2027-01-15T04:59:00Z')).puzzleDate).toBe('2027-01-15')
  })

  it('keeps the same wall clock across the night the clocks go forward', () => {
    // The clocks go forward at 2am on 2027-03-14, so that night is still EST:
    // 11:59 PM on the 13th is 04:59 UTC, and the UTC instant moves an hour
    // earlier only for the night after it. The wall clock never moves.
    expect(mockPuzzle(new Date('2027-03-14T04:58:00Z')).puzzleDate).toBe('2027-03-13')
    expect(mockPuzzle(new Date('2027-03-14T04:59:00Z')).puzzleDate).toBe('2027-03-14')
    expect(mockPuzzle(new Date('2027-03-13T17:00:00Z')).endsAt).toBe('2027-03-14T04:59:00.000Z')
    expect(mockPuzzle(new Date('2027-03-14T17:00:00Z')).endsAt).toBe('2027-03-15T03:59:00.000Z')
    expect(toronto('2027-03-14T04:59:00.000Z')).toContain('23:59')
    expect(toronto('2027-03-15T03:59:00.000Z')).toContain('23:59')
  })

  it('keeps the same wall clock across the night the clocks go back', () => {
    // Back an hour at 2am on 2027-11-07: that night is still EDT (03:59 UTC),
    // and the night after it is EST (04:59 UTC).
    expect(mockPuzzle(new Date('2027-11-06T17:00:00Z')).endsAt).toBe('2027-11-07T03:59:00.000Z')
    expect(mockPuzzle(new Date('2027-11-07T17:00:00Z')).endsAt).toBe('2027-11-08T04:59:00.000Z')
    expect(toronto('2027-11-07T03:59:00.000Z')).toContain('23:59')
    expect(toronto('2027-11-08T04:59:00.000Z')).toContain('23:59')
  })
})
