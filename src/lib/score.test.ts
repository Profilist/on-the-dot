import { describe, expect, it } from 'vitest'
import type { GuessResult } from '../../supabase/functions/_shared/contracts.ts'
import { isOnTheDot, MAX_SCORE, scoreTitle, verdictFor } from './score'

const g = (outcome: GuessResult['outcome'], rank: number | null = null) => ({ outcome, rank })

it('counts any rank from #90 through #100 as on the dot', () => {
  expect(isOnTheDot(89)).toBe(false)
  expect(isOnTheDot(null)).toBe(false)
  expect(isOnTheDot(90)).toBe(true)
  expect(isOnTheDot(100)).toBe(true)
})

describe('verdictFor', () => {
  it('uses the game words across the scale', () => {
    expect(verdictFor(g('hit', 100)).label).toBe('Dotted!')
    expect(verdictFor(g('hit', 93)).label).toBe('On the dot!')
    expect(verdictFor(g('hit', 93)).line).toBe('7 from the dot')
    expect(verdictFor(g('hit', 80)).label).toBe('Hot')
    expect(verdictFor(g('hit', 60)).label).toBe('Warm')
    expect(verdictFor(g('hit', 30)).label).toBe('Cold')
    expect(verdictFor(g('hit', 3)).label).toBe('Too famous')
    expect(verdictFor(g('miss')).label).toBe('Off the board')
    expect(verdictFor(g('duplicate')).label).toBe('Already on the board')
    expect(verdictFor(g('timeout')).label).toBe("Time's up")
  })

  it('never borrows another game\'s terms', () => {
    const all = [100, 95, 80, 60, 30, 3].map((r) => verdictFor(g('hit', r)))
    for (const v of all) expect(`${v.label} ${v.line}`.toLowerCase()).not.toMatch(/deep|cut|dive|depth/)
  })
})

describe('scoreTitle', () => {
  it.each([
    [0, 29, 'Lagging?'],
    [30, 59, 'Did you get enough sleep?'],
    [60, 66, 'Pretty good!'],
    [67, 67, '676767'],
    [68, 99, 'Pretty good!'],
    [100, 149, 'Really good!'],
    [150, 179, 'BANG'],
    [180, 199, 'Wizard...'],
    [200, 229, 'Genius?'],
    [230, 279, 'WoW'],
    [280, 299, 'OMG'],
    [300, MAX_SCORE, 'ON THE DOT'],
  ] as const)('uses the finish message for scores %i through %i', (low, high, message) => {
    for (let score: number = low; score <= high; score++) {
      expect(scoreTitle(score)).toBe(message)
    }
  })
})
