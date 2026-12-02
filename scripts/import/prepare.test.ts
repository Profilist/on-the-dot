import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { ContentSnapshot } from '../../supabase/functions/_shared/contracts.ts'
import { legacyRowsToSnapshot, type LegacyRow } from './legacy.ts'
import { prepareSnapshot, SnapshotError, TODO_CLUE } from './prepare.ts'

const fixture = (): ContentSnapshot =>
  JSON.parse(readFileSync(new URL('./fixtures/seed/test-countries.json', import.meta.url), 'utf8'))

function problemsOf(raw: unknown, options = {}): string[] {
  try {
    prepareSnapshot(raw, options)
  } catch (e) {
    if (e instanceof SnapshotError) return e.problems
    throw e
  }
  return []
}

test('a valid file prepares, with the title as the first spelling', () => {
  const p = prepareSnapshot(fixture())
  assert.equal(p.items.length, 100)
  assert.equal(p.status, 'approved')
  const us = p.items[0]
  assert.equal(us.title, 'United States')
  assert.deepEqual(us.aliases[0], { alias: 'United States', normalized: 'united states' })
  assert.ok(us.aliases.some((a) => a.normalized === 'usa'))
  const ivory = p.items.find((i) => i.title === "Côte d'Ivoire")!
  assert.equal(ivory.aliases[0].normalized, 'cote divoire')
})

test('fuzzyCollisions turn off fuzzy_ok for the listed items only', () => {
  const p = prepareSnapshot(fixture())
  const off = p.items.filter((i) => !i.fuzzyOk).map((i) => i.title).sort()
  // Iceland is a candidate, so only Ireland's side is an item.
  assert.deepEqual(off, ['Iran', 'Iraq', 'Ireland'])
})

test('a fuzzy collision naming something that is not in the file is rejected', () => {
  const f = fixture()
  f.review.fuzzyCollisions.push(['Iran', 'Narnia'])
  assert.match(problemsOf(f).join('\n'), /"Narnia" is neither a list item nor a candidate/)
})

test('one spelling for two items is rejected', () => {
  const f = fixture()
  f.items[1].aliases.push('U.S.A.') // China gets "usa"
  assert.match(problemsOf(f).join('\n'), /"U\.S\.A\." \(normalized "usa"\) is a spelling of both #1 "United States" and #2 "China"/)
})

test('a candidate equal to an item spelling is rejected', () => {
  const f = fixture()
  f.candidates.push({ name: 'Holland', metricValue: null }) // alias of Netherlands
  assert.match(problemsOf(f).join('\n'), /candidate "Holland".*Netherlands/)
  const g = fixture()
  g.candidates.push({ name: 'the  CHINA!', metricValue: null })
  assert.match(problemsOf(g).join('\n'), /candidate "the {2}CHINA!" \(normalized "china"\)/)
})

test('spellings that collapse within one item are deduplicated, not rejected', () => {
  const f = fixture()
  f.items[17].aliases.push('Turkiye', 'TÜRKIYE') // Turkey already has "Türkiye"
  const p = prepareSnapshot(f)
  assert.deepEqual(
    p.items.find((i) => i.title === 'Turkey')!.aliases.map((a) => a.normalized),
    ['turkey', 'turkiye'],
  )
})

test('ranks must be competition ranks: 1, 2, 2, 4', () => {
  const tie = fixture()
  tie.items[3].rank = 3 // Indonesia ties India: 1, 2, 3, 3, 5 is fine
  assert.deepEqual(problemsOf(tie), [])
  const gap = fixture()
  gap.items[10].rank = 12
  assert.match(problemsOf(gap).join('\n'), /ranks: .* has rank 12 but sits at position 11/)
  const badTie = fixture()
  badTie.items[4].rank = 4 // 1, 2, 3, 4, 4, 6 is fine; but make #6 claim 5:
  badTie.items[5].rank = 5
  assert.match(problemsOf(badTie).join('\n'), /has rank 5 but sits at position 6; expected 6/)
})

test('fewer than 50 candidates is rejected unless the legacy override is on', () => {
  const f = fixture()
  f.candidates = f.candidates.slice(0, 10)
  f.review.fuzzyCollisions = [["Iran", "Iraq"]] // Iceland was cut with the candidates
  assert.match(problemsOf(f).join('\n'), /candidates/)
  const p = prepareSnapshot(f, { legacyAllowFewCandidates: true })
  assert.equal(p.reviewNotes.legacyFewCandidates, true)
  assert.ok(p.warnings.some((w) => w.includes('legacy override')))
})

test('metricFormat none requires an anchorClue', () => {
  const f = fixture()
  f.category.metricFormat = 'none'
  assert.match(problemsOf(f).join('\n'), /anchorClue/)
})

test('no clue and no #100 metric is rejected', () => {
  const f = fixture()
  f.items[99].metricValue = null
  assert.match(problemsOf(f).join('\n'), /cannot be generated/)
})

test('legacy rows convert: ranks past 100 become candidates, repeated aliases drop', () => {
  const rows: LegacyRow[] = Array.from({ length: 103 }, (_, i) => ({
    rank: i + 1,
    title: `Film ${i + 1}`,
    aliases: i === 0 ? ['film 1', 'Film One', 'Film One'] : null,
    category: 'grossing movies',
  }))
  rows.push({ rank: null, title: 'broken', aliases: null, category: null })
  const { snapshot, notes } = legacyRowsToSnapshot(
    { table: 'grossing movies', slug: 'highest-grossing-movies', family: 'movies' },
    rows,
    '2026-12-01T00:00:00Z',
  )
  assert.equal(snapshot.items.length, 100)
  assert.deepEqual(snapshot.items[0].aliases, ['Film One'])
  assert.deepEqual(snapshot.candidates.map((c) => c.name), ['Film 101', 'Film 102', 'Film 103'])
  assert.equal(snapshot.anchorClue, TODO_CLUE)
  assert.equal(snapshot.category.metricFormat, 'none')
  assert.equal(notes.length, 1)
  assert.equal(problemsOf(snapshot, { legacyAllowFewCandidates: true }).length, 0)
  assert.ok(problemsOf(snapshot).length > 0)
})
