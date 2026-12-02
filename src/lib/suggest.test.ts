import { describe, expect, it } from 'vitest'
import { foldForSearch, suggest } from './suggest'

const POOL = [
  'Austria',
  'Australia',
  'Bosnia and Herzegovina',
  'Côte d’Ivoire',
  'Greece',
  'Green Day',
  'Guinea',
  'Papua New Guinea',
  'Equatorial Guinea',
  'Spider-Man',
  'The Beatles',
  'AT&T',
  'Beyoncé',
]
const names = (q: string, opts?: Parameters<typeof suggest>[2]) => suggest(q, POOL, opts).map((s) => s.name)

describe('suggest', () => {
  it('offers nothing for an empty query', () => {
    expect(names('')).toEqual([])
    expect(names('   ')).toEqual([])
  })

  it('puts names that start with the query first, shortest first', () => {
    expect(names('aus')).toEqual(['Austria', 'Australia'])
    expect(names('gr')).toEqual(['Greece', 'Green Day'])
  })

  it('then names with a later word starting with it', () => {
    expect(names('guin')).toEqual(['Guinea', 'Papua New Guinea', 'Equatorial Guinea'])
  })

  it('matches word starts, not the middle of words', () => {
    expect(names('ustr')).toEqual([])
    expect(names('beatles')).toEqual(['The Beatles'])
  })

  it('ignores case, accents, punctuation and spacing', () => {
    expect(names('beyonce')).toEqual(['Beyoncé'])
    expect(names('cote d')).toEqual(['Côte d’Ivoire'])
    expect(names('spiderman')).toEqual(['Spider-Man'])
    expect(names('spider man')).toEqual(['Spider-Man'])
    expect(names('at and')).toEqual(['AT&T'])
  })

  it('never returns anything outside the pool', () => {
    for (const q of ['a', 'g', 'gr', 'xyz', 'the']) {
      for (const n of names(q)) expect(POOL).toContain(n)
    }
  })

  it('limits the list', () => {
    expect(names('g', { limit: 2 })).toHaveLength(2)
  })

  it('leaves out names already guessed', () => {
    expect(names('gre', { exclude: ['greece'] })).toEqual(['Green Day'])
  })

  it('marks the matched part for bolding', () => {
    const [first] = suggest('new gui', POOL)
    expect(first.name).toBe('Papua New Guinea')
    expect(first.name.slice(first.match!.start, first.match!.end)).toBe('New Gui')
    const [b] = suggest('beyon', POOL)
    expect(b.name.slice(b.match!.start, b.match!.end)).toBe('Beyon')
  })
})

describe('foldForSearch', () => {
  it('folds the way players type', () => {
    expect(foldForSearch('  Côte  d’Ivoire!').text).toBe('cote d ivoire')
    expect(foldForSearch('Straße').text).toBe('strasse')
  })
})
