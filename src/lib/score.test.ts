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
  it('is the guess scale, by the average of the four', () => {
    expect(scoreTitle(MAX_SCORE)).toBe('Perfect 394')
    expect(scoreTitle(360)).toBe('On the dot')
    expect(scoreTitle(359)).toBe('Hot')
    expect(scoreTitle(300)).toBe('Hot')
    expect(scoreTitle(200)).toBe('Warm')
    expect(scoreTitle(100)).toBe('Cold')
    expect(scoreTitle(12)).toBe('Too famous')
    expect(scoreTitle(0)).toBe('Off the board')
  })

  it('leads with a dotted #100, the moment worth sharing', () => {
    const dottedGame = [g('hit', 100), g('hit', 2), g('miss'), g('timeout')]
    expect(scoreTitle(102, dottedGame)).toBe('Dotted!')
    expect(scoreTitle(MAX_SCORE, [g('hit', 100), g('hit', 99), g('hit', 98), g('hit', 97)])).toBe('Perfect 394')
  })
})
