import { describe, expect, it } from 'vitest'
import type { GuessResult } from '../../supabase/functions/_shared/contracts.ts'
import { buildShareText, splitSteamCredit } from './share'

const base = { metricValue: null, crowdPercent: null, elapsedMs: 1000 }
const hit = (index: number, rank: number, title: string): GuessResult => ({
  ...base,
  index,
  text: title.toLowerCase(),
  outcome: 'hit',
  rank,
  title,
})
const miss = (index: number, text: string): GuessResult => ({ ...base, index, text, outcome: 'miss', rank: null, title: null })
const timeout = (index: number): GuessResult => ({ ...base, index, text: '', outcome: 'timeout', rank: null, title: null })
const dup = (index: number, title: string): GuessResult => ({ ...base, index, text: title, outcome: 'duplicate', rank: null, title })

describe('buildShareText', () => {
  const guesses = [hit(0, 92, 'Papua New Guinea'), miss(1, 'Atlantis'), hit(2, 88, 'Uranus'), timeout(3)]
  const text = buildShareText({ puzzleNo: 12, category: 'countries by population', score: 180, guesses })

  it('marks a game where the player peeked at #100', () => {
    const peeked = buildShareText({ puzzleNo: 12, category: 'countries by population', score: 180, guesses, hintUsed: true })
    expect(peeked.split('\n')[1]).toBe('180/394 · Wizard... 👀')
    expect(text.split('\n')[1]).toBe('180/394 · Wizard...')
  })

  it('has the puzzle number, category, score, board rows, ranks and URL', () => {
    expect(text).toBe(
      [
        'On the Dot #12 · Countries by population',
        '180/394 · Wizard...',
        '',
        '⚪⚪⚪⚪⚪⚪⚪🟠⚪⚪',
        '⚪🔴⚪⚪⚪⚪⚪⚪⚪⚪',
        '#92 ✕ #88 ✕',
        '',
        'https://www.playonthedot.com',
      ].join('\n'),
    )
  })

  it('is spoiler-free: no names, typed or canonical', () => {
    for (const word of ['Papua', 'Atlantis', 'Uranus', 'atlantis', 'uranus']) expect(text).not.toContain(word)
  })

  it('marks repeats and timeouts with ✕', () => {
    const t = buildShareText({
      puzzleNo: 1,
      category: 'x',
      score: 100,
      guesses: [hit(0, 100, 'A'), dup(1, 'A'), timeout(2), timeout(3)],
    })
    expect(t.split('\n')[5]).toBe('#100 ✕ ✕ ✕')
    // A dotted #100 gets its own mark.
    expect(t.split('\n')[4]).toBe('⚪⚪⚪⚪⚪⚪⚪⚪⚪🎯')
  })
})

describe('splitSteamCredit', () => {
  it('finds the word Steam', () => {
    expect(splitSteamCredit('Data from Steam; not endorsed by Valve')).toEqual({
      before: 'Data from ',
      steam: 'Steam',
      after: '; not endorsed by Valve',
    })
  })
  it('ignores notes without it', () => {
    expect(splitSteamCredit('Data from Twitch')).toBeNull()
    expect(splitSteamCredit('Steampunk fans')).toBeNull()
  })
})
