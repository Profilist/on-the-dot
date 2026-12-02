import { describe, expect, it } from 'vitest'
import { GUESS_GRACE_SECONDS, GUESS_SECONDS, type GuessResult } from './contracts.ts'
import {
  buildGameList,
  DEFAULT_CLOCK,
  editDistance,
  guessDeadline,
  hitItems,
  judgeGuess,
  judgementToResult,
  nearestItem,
  percent,
  recordGuess,
  scoreOf,
  settleTimeouts,
  type ListItem,
  type PlayState,
} from './game.ts'
import { normalizeTitle } from './matcher.ts'

const item = (id: number, rank: number, title: string, aliases: string[] = [], fuzzyOk = true): ListItem => ({
  id,
  rank,
  title,
  metricValue: rank * 1000,
  fuzzyOk,
  normalized: [title, ...aliases].map(normalizeTitle),
})

const list = buildGameList(
  [
    item(1, 100, 'Taylor Swift', ['Taylor', 'T Swift']),
    item(2, 99, 'Beyoncé'),
    item(3, 98, 'Iran', [], false),
    item(4, 97, 'Iraq', [], false),
    item(5, 50, 'Spider-Man'),
  ],
  ['Toy Story 4', 'Rihanna'].map(normalizeTitle),
)

const t0 = new Date('2026-12-02T12:00:00Z')
const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000)
const fresh = (variant: 'timed' | 'untimed' = 'timed'): PlayState => ({
  variant,
  guesses: [],
  score: 0,
  clockStartedAt: t0,
})

describe('settleTimeouts', () => {
  // A 30-second clock keeps the arithmetic below readable; the default is checked separately.
  const CLOCK_30 = { guessSeconds: 30, graceSeconds: 3 }
  it('the default clock is the contract\'s', () => {
    expect(DEFAULT_CLOCK).toEqual({ guessSeconds: GUESS_SECONDS, graceSeconds: GUESS_GRACE_SECONDS })
  })
  it('allows 65 seconds for the first guess and 60 for the next, even after an early guess', () => {
    const state = fresh()
    expect(guessDeadline(state, DEFAULT_CLOCK)).toEqual(at(65))
    expect(settleTimeouts(state, at(64.9), DEFAULT_CLOCK).added).toEqual([])
    const result = judgementToResult(judgeGuess('Taylor', list, []), 'Taylor', 0, 2000, null)
    expect(guessDeadline(recordGuess(state, result, at(2)), DEFAULT_CLOCK)).toEqual(at(62))
  })
  it('allows network grace on top of the first deadline', () => {
    expect(settleTimeouts(fresh(), at(38), CLOCK_30).added).toEqual([])
  })
  it('the next clock starts at the first deadline, including the head start', () => {
    const { state, added } = settleTimeouts(fresh(), at(38.5), CLOCK_30)
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ index: 0, outcome: 'timeout', text: '', elapsedMs: 35_000 })
    expect(state.clockStartedAt).toEqual(at(35))
    expect(guessDeadline(state, CLOCK_30)).toEqual(at(65))
  })
  it('several timeouts for a player who left', () => {
    const { state, added } = settleTimeouts(fresh(), at(69), CLOCK_30)
    expect(added.map((g) => g.index)).toEqual([0, 1])
    expect(added.map((g) => g.elapsedMs)).toEqual([35_000, 30_000])
    expect(state.clockStartedAt).toEqual(at(65))
  })
  it('finishes the game when all four ran out', () => {
    const { state, added } = settleTimeouts(fresh(), at(1000), DEFAULT_CLOCK)
    expect(added).toHaveLength(4)
    expect(state.clockStartedAt).toBeNull()
    expect(guessDeadline(state, DEFAULT_CLOCK)).toBeNull()
  })
  it('never for untimed', () => {
    expect(settleTimeouts(fresh('untimed'), at(1000), DEFAULT_CLOCK).added).toEqual([])
    expect(guessDeadline(fresh('untimed'), DEFAULT_CLOCK)).toBeNull()
  })
  it('respects a shortened clock', () => {
    const clock = { guessSeconds: 2, graceSeconds: 3 }
    expect(guessDeadline(fresh(), clock)).toEqual(at(7))
    expect(settleTimeouts(fresh(), at(10.1), clock).added).toHaveLength(1)
  })
})

describe('judgeGuess', () => {
  it('blank is a timeout', () => {
    expect(judgeGuess('', list, [])).toEqual({ outcome: 'timeout' })
    expect(judgeGuess('   ', list, [])).toEqual({ outcome: 'timeout' })
  })
  it('exact, alias and typo hits', () => {
    expect(judgeGuess('taylor swift', list, [])).toMatchObject({ outcome: 'hit', item: { id: 1 } })
    expect(judgeGuess('T-Swift', list, [])).toMatchObject({ outcome: 'hit', item: { id: 1 } })
    expect(judgeGuess('Beyonce', list, [])).toMatchObject({ outcome: 'hit', item: { id: 2 } })
    expect(judgeGuess('Tayolr Swift', list, [])).toMatchObject({ outcome: 'hit', item: { id: 1 } })
    expect(judgeGuess('spiderman', list, [])).toMatchObject({ outcome: 'hit', item: { id: 5 } })
  })
  it('duplicate', () => {
    expect(judgeGuess('Taylor', list, [list.byId.get(1)!])).toMatchObject({ outcome: 'duplicate', item: { id: 1 } })
  })
  it('misses: off-list and nothing', () => {
    expect(judgeGuess('Rihanna', list, [])).toEqual({ outcome: 'miss', offList: true })
    expect(judgeGuess('Drake', list, [])).toEqual({ outcome: 'miss', offList: false })
    expect(judgeGuess('Irak', list, [])).toEqual({ outcome: 'miss', offList: false })
    expect(judgeGuess('Taylor Swfit', list, [])).toEqual({ outcome: 'miss', offList: false })
  })
})

describe('results and score', () => {
  it('builds contract-shaped results', () => {
    const hit = judgementToResult({ outcome: 'hit', item: list.byId.get(1)! }, 'taylor', 0, 1234.4, 12.5)
    expect(hit).toEqual({
      index: 0, text: 'taylor', outcome: 'hit', rank: 100, title: 'Taylor Swift',
      metricValue: 100_000, crowdPercent: 12.5, elapsedMs: 1234,
    })
    const dup = judgementToResult({ outcome: 'duplicate', item: list.byId.get(1)! }, 'taylor', 1, 10, null)
    expect(dup).toMatchObject({ outcome: 'duplicate', rank: null, title: 'Taylor Swift', metricValue: null })
    const miss = judgementToResult({ outcome: 'miss', offList: true }, 'Rihanna', 2, 10, null)
    expect(miss).toMatchObject({ outcome: 'miss', rank: null, title: null })
    const timeout = judgementToResult({ outcome: 'timeout' }, 'ignored', 3, 31_000, null)
    expect(timeout).toMatchObject({ outcome: 'timeout', text: '', elapsedMs: 31_000 })
  })
  it('records guesses, scores hits, stops the clock after four', () => {
    let state = fresh()
    const guesses: GuessResult[] = [
      judgementToResult({ outcome: 'hit', item: list.byId.get(1)! }, 'a', 0, 1, null),
      judgementToResult({ outcome: 'duplicate', item: list.byId.get(1)! }, 'b', 1, 1, null),
      judgementToResult({ outcome: 'hit', item: list.byId.get(2)! }, 'c', 2, 1, null),
      judgementToResult({ outcome: 'miss', offList: false }, 'd', 3, 1, null),
    ]
    guesses.forEach((g, i) => {
      state = recordGuess(state, g, at(i + 1))
    })
    expect(state.score).toBe(199)
    expect(scoreOf(state.guesses)).toBe(199)
    expect(state.clockStartedAt).toBeNull()
    expect(hitItems(state.guesses, list).map((i) => i.id)).toEqual([1, 2])
  })
})

describe('miss log helpers', () => {
  it('editDistance', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3)
    expect(editDistance('', 'abc')).toBe(3)
    expect(editDistance('same', 'same')).toBe(0)
    expect(editDistance('abcdef', 'zzzzzz', 2)).toBe(3)
  })
  it('nearestItem', () => {
    expect(nearestItem('taylor swiift', list)?.id).toBe(1)
    expect(nearestItem('spidrmn', list)?.id).toBe(5)
    expect(nearestItem('pizza', list)).toBeNull()
    expect(nearestItem('!!!', list)).toBeNull()
  })
})

describe('percent', () => {
  it('one decimal, clamped, null without a crowd', () => {
    expect(percent(1, 3)).toBe(33.3)
    expect(percent(5, 4)).toBe(100)
    expect(percent(0, 0)).toBeNull()
  })
})
