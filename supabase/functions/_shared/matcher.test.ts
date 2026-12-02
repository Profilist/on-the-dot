import { describe, expect, it } from 'vitest'
import {
  compactTitle,
  findFuzzyCollisions,
  matchGuess,
  normalizeTitle,
  withFuzzyFlags,
  type MatchEntry,
} from './matcher.ts'

/** A list built from [title, ...aliases] rows; ids are the row indexes. */
function list(...rows: Array<string | string[]>): MatchEntry[] {
  return rows.map((row, id) => {
    const spellings = Array.isArray(row) ? row : [row]
    return { id, normalized: spellings.map(normalizeTitle), fuzzyOk: true }
  })
}

function offList(...names: string[]): Set<string> {
  return new Set(names.map(normalizeTitle))
}

const NONE = new Set<string>()

/** The result of guessing against a list with no off-list candidates. */
function guess(text: string, entries: MatchEntry[], off: ReadonlySet<string> = NONE) {
  return matchGuess(text, entries, off)
}

describe('normalizeTitle', () => {
  it.each([
    ['Beyoncé', 'beyonce'],
    ['BEYONCÉ', 'beyonce'],
    ['Mötley Crüe', 'motley crue'],
    ['Søren', 'soren'],
    ['Straße', 'strasse'],
    ['Æon Flux', 'aeon flux'],
    ['Łódź', 'lodz'],
    ['İstanbul', 'istanbul'],
    ['ﬁre', 'fire'],
    ['Ｔｏｙ Ｓｔｏｒｙ', 'toy story'],
  ])('folds accents and compatibility forms: %s → %s', (input, expected) => {
    expect(normalizeTitle(input)).toBe(expected)
  })

  it('turns & into "and"', () => {
    expect(normalizeTitle('Simon & Garfunkel')).toBe('simon and garfunkel')
    expect(normalizeTitle('Simon&Garfunkel')).toBe('simon and garfunkel')
  })

  it('drops a leading "the" only as a whole word, and only at the start', () => {
    expect(normalizeTitle('The Beatles')).toBe('beatles')
    expect(normalizeTitle('  THE   Weeknd ')).toBe('weeknd')
    expect(normalizeTitle('Theory of Everything')).toBe('theory of everything')
    expect(normalizeTitle('Catch the Wind')).toBe('catch the wind')
    expect(normalizeTitle('The')).toBe('the')
    expect(normalizeTitle('The The')).toBe('the')
  })

  it('turns hyphens, dashes and slashes into spaces and drops other punctuation', () => {
    expect(normalizeTitle('Spider-Man')).toBe('spider man')
    expect(normalizeTitle('Spider–Man')).toBe('spider man')
    expect(normalizeTitle('AC/DC')).toBe('ac dc')
    expect(normalizeTitle("Don't Stop Believin'")).toBe('dont stop believin')
    expect(normalizeTitle('Mr. Brightside!')).toBe('mr brightside')
    expect(normalizeTitle('Star Wars: Episode IV')).toBe('star wars episode iv')
  })

  it('keeps letters and marks of non-Latin scripts', () => {
    expect(normalizeTitle('進撃の巨人')).toBe('進撃の巨人')
    // The dakuten survive: ガンダム is not カンタム.
    expect(normalizeTitle('ガンダム')).toBe('ガンダム')
    expect(normalizeTitle('ガンダム')).not.toBe(normalizeTitle('カンタム'))
    // Half-width katakana become full-width.
    expect(normalizeTitle('ｶﾞﾝﾀﾞﾑ')).toBe('ガンダム')
    // Hangul stays composed.
    expect(normalizeTitle('방탄소년단')).toBe('방탄소년단')
    // Devanagari vowel signs are marks and must not be stripped.
    expect(normalizeTitle('हिन्दी')).toBe('हिन्दी')
    expect(normalizeTitle('Москва')).toBe('москва')
  })

  it('keeps digits', () => {
    expect(normalizeTitle('Blink-182')).toBe('blink 182')
    expect(normalizeTitle('Toy Story 3')).toBe('toy story 3')
  })

  it('returns "" for empty, whitespace and punctuation-only input', () => {
    expect(normalizeTitle('')).toBe('')
    expect(normalizeTitle('   \t\n ')).toBe('')
    expect(normalizeTitle('?!.')).toBe('')
  })

  it('compactTitle removes spaces', () => {
    expect(compactTitle(normalizeTitle('Spider-Man'))).toBe('spiderman')
  })
})

describe('matchGuess: exact matches (rule 1)', () => {
  const entries = list(['Taylor Swift', 'Tay Tay'], 'Beyoncé', 'Simon & Garfunkel', 'The Beatles')

  it('matches the title', () => {
    expect(guess('Taylor Swift', entries)).toEqual({ kind: 'hit', id: 0, via: 'exact' })
  })

  it('matches an alias', () => {
    expect(guess('tay tay', entries)).toEqual({ kind: 'hit', id: 0, via: 'exact' })
  })

  it('ignores case, punctuation and extra whitespace', () => {
    expect(guess('  TAYLOR   swift!! ', entries)).toEqual({ kind: 'hit', id: 0, via: 'exact' })
  })

  it('matches accents both ways', () => {
    expect(guess('Beyonce', entries)).toEqual({ kind: 'hit', id: 1, via: 'exact' })
    expect(guess('BEYONCÉ', entries)).toEqual({ kind: 'hit', id: 1, via: 'exact' })
    const plain = list('Beyonce')
    expect(guess('Beyoncé', plain)).toEqual({ kind: 'hit', id: 0, via: 'exact' })
  })

  it('treats & and "and" the same', () => {
    expect(guess('Simon and Garfunkel', entries)).toEqual({ kind: 'hit', id: 2, via: 'exact' })
    expect(guess('simon & garfunkel', entries)).toEqual({ kind: 'hit', id: 2, via: 'exact' })
  })

  it('ignores a leading "the" on either side', () => {
    expect(guess('Beatles', entries)).toEqual({ kind: 'hit', id: 3, via: 'exact' })
    expect(guess('the beatles', entries)).toEqual({ kind: 'hit', id: 3, via: 'exact' })
    expect(guess('The Taylor Swift', entries)).toEqual({ kind: 'hit', id: 0, via: 'exact' })
  })

  it('a spelling shared by two items is ambiguous and matches nothing', () => {
    const shared = list(['Congo', 'Republic of the Congo'], ['DR Congo', 'Congo'])
    expect(guess('Congo', shared)).toEqual({ kind: 'none' })
    expect(guess('DR Congo', shared)).toEqual({ kind: 'hit', id: 1, via: 'exact' })
  })

  it('an exact match wins even when the item is not fuzzyOk', () => {
    const entries = [{ id: 7, normalized: ['michaela'], fuzzyOk: false }]
    expect(guess('Michaela', entries)).toEqual({ kind: 'hit', id: 7, via: 'exact' })
  })
})

describe('matchGuess: spaces and hyphens', () => {
  it.each(['Spider-Man', 'Spiderman', 'Spider Man', 'spider - man', 'SPIDER–MAN'])(
    '%s matches Spider-Man exactly',
    (text) => {
      expect(guess(text, list('Spider-Man'))).toEqual({ kind: 'hit', id: 0, via: 'exact' })
      expect(guess(text, list('Spiderman'))).toEqual({ kind: 'hit', id: 0, via: 'exact' })
    },
  )

  it('applies the word rules to the list spelling, whatever the guess spacing', () => {
    // "spider" (6 letters) is the edited word either way.
    expect(guess('spidr man', list('Spider-Man'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    expect(guess('spidrman', list('Spider-Man'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    // "man" is 3 letters: no typo there.
    expect(guess('spider mn', list('Spider-Man'))).toEqual({ kind: 'none' })
    expect(guess('spidermn', list('Spider-Man'))).toEqual({ kind: 'none' })
  })
})

describe('matchGuess: typos (rule 2)', () => {
  it('accepts one substitution, deletion, insertion or adjacent swap', () => {
    const entries = list('Beyoncé', 'Rihanna', 'Eminem', 'Madonna')
    expect(guess('Beyonse', entries)).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    expect(guess('Rihana', entries)).toEqual({ kind: 'hit', id: 1, via: 'typo' })
    expect(guess('Madonnna', entries)).toEqual({ kind: 'hit', id: 3, via: 'typo' })
    expect(guess('Madonnas', entries)).toEqual({ kind: 'hit', id: 3, via: 'typo' })
    expect(guess('Eminme', entries)).toEqual({ kind: 'hit', id: 2, via: 'typo' })
  })

  it('accepts a typo in a single word of a longer title', () => {
    const entries = list('Taylor Swift', 'Kendrick Lamar', 'Billie Eilish')
    expect(guess('Billie Eilsih', entries)).toEqual({ kind: 'hit', id: 2, via: 'typo' })
    expect(guess('Tayolr Swift', entries)).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    expect(guess('Taylorr Swift', entries)).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    expect(guess('Kendrik Lamar', entries)).toEqual({ kind: 'hit', id: 1, via: 'typo' })
  })

  it('accepts a typo against an alias', () => {
    const entries = list(['The Weeknd', 'Abel Tesfaye'])
    expect(guess('Abel Tesfye', entries)).toEqual({ kind: 'hit', id: 0, via: 'typo' })
  })

  describe('one edit in the whole guess', () => {
    const entries = list('Taylor Swift', 'Beyoncé')
    it.each(['Tayolr Swfit', 'Taylro Swiftt', 'Beyonse Knowles', 'Byonse', 'Beyyonse'])(
      'rejects %s',
      (text) => {
        expect(guess(text, entries)).toEqual({ kind: 'none' })
      },
    )
  })

  describe('the edited word must be at least 6 letters', () => {
    it('accepts a typo in a 6-letter word', () => {
      expect(guess('Eminen', list('Eminem'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
      expect(guess('Spidr', list('Spider'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    })

    it.each([
      ['Drak', 'Drake'],
      ['Adelle', 'Adele'],
      ['Taylor Swfit', 'Taylor Swift'],
      ['Toy Storry', 'Toy Story'],
      ['Usherr', 'Usher'],
    ])('rejects %s for %s', (text, title) => {
      expect(guess(text, list(title))).toEqual({ kind: 'none' })
    })
  })

  describe('the first letter must be right', () => {
    const entries = list('Beyoncé', 'Billie Eilish', 'Ariana Grande')
    it.each([
      ['Ceyonce', 'substituted'],
      ['eyonce', 'deleted'],
      ['xBeyonce', 'inserted before'],
      ['eByonce', 'swapped'],
      ['Billie Xeilish', 'substituted in a later word'],
      ['Ariana rande', 'deleted from a later word'],
      ['Billie xEilish', 'inserted before a later word'],
      // Spaces in the guess are ignored, so this is the same as the one above.
      ['Billiex Eilish', 'inserted at a word boundary'],
    ])('rejects %s (first letter %s)', (text) => {
      expect(guess(text, entries)).toEqual({ kind: 'none' })
    })

    it('accepts a repeated letter at a word boundary, which can be read inside the word', () => {
      // "billieilish" drops either e; dropping the last e of "billie" is allowed.
      expect(guess('Billie ilish', entries)).toEqual({ kind: 'hit', id: 1, via: 'typo' })
    })
  })

  describe('digits match exactly', () => {
    it.each([
      ['Toy Story 4', ['Toy Story 3']],
      ['Blink-183', ['Blink-182']],
      ['Blink183', ['Blink182']],
      ['Blnk182', ['Blink182']],
      ['Rihanna1', ['Rihanna']],
      ['Rihan1a', ['Rihanna']],
      ['Avengers 2', ['Avengers']],
    ])('rejects %s', (text, rows) => {
      expect(guess(text, list(...rows))).toEqual({ kind: 'none' })
    })

    it('still allows a typo in a letters-only word next to a number', () => {
      expect(guess('Avengrs 2', list('Avengers 2'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    })
  })

  it('needs fuzzyOk', () => {
    const entries = [{ id: 3, normalized: ['rihanna'], fuzzyOk: false }]
    expect(guess('Rihana', entries)).toEqual({ kind: 'none' })
  })

  describe('exactly one item within one edit', () => {
    it('rejects a typo one edit from two items', () => {
      const entries = list('Michaela', 'Michaels')
      expect(guess('Michaelz', entries)).toEqual({ kind: 'none' })
    })

    it('counts items within one edit even when that edit is not an allowed typo', () => {
      // "Mason" is an allowed typo of "Masons", and one (disallowed) edit from "Jason".
      expect(guess('Mason', list('Masons'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
      expect(guess('Mason', list('Jason', 'Masons'))).toEqual({ kind: 'none' })
    })

    it('rejects a typo that is also one edit from an off-list candidate', () => {
      const entries = list('Madonna')
      expect(guess('Madonn', entries)).toEqual({ kind: 'hit', id: 0, via: 'typo' })
      expect(guess('Madonn', entries, offList('Madonne'))).toEqual({ kind: 'none' })
    })

    it('counts an item once however many of its spellings are close', () => {
      const entries = list(['Michaela', 'Michaella'])
      expect(guess('Michaelaa', entries)).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    })
  })

  it('never allows two edits', () => {
    expect(guess('Rhiana', list('Rihanna'))).toEqual({ kind: 'none' })
  })
})

describe('matchGuess: off-list candidates (rule 3)', () => {
  it('an exact off-list guess is off_list', () => {
    expect(guess('Jason', list('Mason'), offList('Jason'))).toEqual({ kind: 'off_list' })
  })

  it('is never corrected into a list item, even one allowed typo away', () => {
    const entries = list('Nirvana')
    expect(guess('Nirvanna', entries)).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    expect(guess('Nirvanna', entries, offList('Nirvanna'))).toEqual({ kind: 'off_list' })
  })

  it('compares off-list candidates the same way (accents, spacing, "the")', () => {
    const off = offList('The Rolling Stones', 'Beyoncé')
    expect(guess('rolling-stones', list('Drake'), off)).toEqual({ kind: 'off_list' })
    expect(guess('Beyonce', list('Drake'), off)).toEqual({ kind: 'off_list' })
  })

  it('a list item wins if a spelling is wrongly both', () => {
    expect(guess('Drake', list('Drake'), offList('Drake'))).toEqual({ kind: 'hit', id: 0, via: 'exact' })
  })
})

describe('matchGuess: no partial names (rule 4)', () => {
  it('"taylor" does not match Taylor Swift without an alias', () => {
    expect(guess('taylor', list('Taylor Swift'))).toEqual({ kind: 'none' })
    expect(guess('swift', list('Taylor Swift'))).toEqual({ kind: 'none' })
    expect(guess('Taylor Swift Music', list('Taylor Swift'))).toEqual({ kind: 'none' })
  })

  it('"taylor" matches Taylor Swift through an alias', () => {
    expect(guess('taylor', list(['Taylor Swift', 'Taylor']))).toEqual({ kind: 'hit', id: 0, via: 'exact' })
  })
})

describe('matchGuess: known false positives of the old matcher', () => {
  it.each([
    ['Toy Story 3', 'Toy Story 4'],
    ['Iran', 'Iraq'],
    ['Mason', 'Jason'],
    ['Ava', 'Eva'],
    ['she', 'The'],
  ])('%s does not match %s', (text, title) => {
    expect(guess(text, list(title))).toEqual({ kind: 'none' })
  })

  it('Toy Story 3 hits Toy Story 3 when both are listed', () => {
    const entries = list('Toy Story 4', 'Toy Story 3')
    expect(guess('toy story 3', entries)).toEqual({ kind: 'hit', id: 1, via: 'exact' })
  })
})

describe('matchGuess: non-Latin titles', () => {
  it('matches Japanese and Korean exactly, including via aliases', () => {
    const entries = list(['進撃の巨人', 'Attack on Titan'], ['방탄소년단', 'BTS'], 'ドラゴンボール')
    expect(guess('進撃の巨人', entries)).toEqual({ kind: 'hit', id: 0, via: 'exact' })
    expect(guess('attack on titan', entries)).toEqual({ kind: 'hit', id: 0, via: 'exact' })
    expect(guess('방탄소년단', entries)).toEqual({ kind: 'hit', id: 1, via: 'exact' })
    expect(guess('bts', entries)).toEqual({ kind: 'hit', id: 1, via: 'exact' })
    expect(guess('ﾄﾞﾗｺﾞﾝﾎﾞｰﾙ', entries)).toEqual({ kind: 'hit', id: 2, via: 'exact' })
  })

  it('allows no typos in Han, kana or Hangul, where one character is a syllable', () => {
    const entries = list('ドラゴンボール', '방탄소년단입니다', '進撃の巨人です')
    expect(guess('ドラゴンボーノ', entries)).toEqual({ kind: 'none' })
    expect(guess('ドラゴンボー', entries)).toEqual({ kind: 'none' })
    expect(guess('방탄소녀단입니다', entries)).toEqual({ kind: 'none' })
    expect(guess('進撃の巨大です', entries)).toEqual({ kind: 'none' })
  })

  it('allows typos in other alphabets under the same rules', () => {
    expect(guess('Москаа', list('Москва'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    expect(guess('Мсоква', list('Москва'))).toEqual({ kind: 'hit', id: 0, via: 'typo' })
    expect(guess('Носква', list('Москва'))).toEqual({ kind: 'none' })
  })
})

describe('matchGuess: empty input', () => {
  it.each(['', '   ', '\t\n', '!!!', 'the'])('%j matches nothing', (text) => {
    expect(guess(text, list('Drake', 'Theo'), offList('Kanye'))).toEqual({ kind: 'none' })
  })

  it('ignores empty spellings in the list', () => {
    const entries = [{ id: 1, normalized: ['', 'drake'], fuzzyOk: true }]
    expect(guess('', entries)).toEqual({ kind: 'none' })
    expect(guess('?', entries, new Set(['']))).toEqual({ kind: 'none' })
  })

  it('matches nothing against an empty list', () => {
    expect(guess('Drake', [])).toEqual({ kind: 'none' })
  })
})

describe('findFuzzyCollisions', () => {
  it('finds pairs within one allowed typo, and nothing else', () => {
    const titles = [
      'Michaela',
      'Michaels',
      'Mason',
      'Jason',
      'Toy Story 3',
      'Toy Story 4',
      'Iran',
      'Iraq',
      'Brandon',
      'Brendon',
      'Rachel',
      'Raquel',
    ]
    expect(findFuzzyCollisions(titles)).toEqual([
      ['Michaela', 'Michaels'],
      ['Brandon', 'Brendon'],
    ])
  })

  it('reports spellings that are the same once normalized', () => {
    expect(findFuzzyCollisions(['Spider-Man', 'Spiderman', 'Beyoncé', 'Beyonce'])).toEqual([
      ['Spider-Man', 'Spiderman'],
      ['Beyoncé', 'Beyonce'],
    ])
  })

  it('counts a typo in either direction', () => {
    // "Adele" is 5 letters, so only "Adeles" can absorb the edit: "Adele" is an
    // allowed typo of "Adeles" but not the other way round.
    expect(findFuzzyCollisions(['Adele', 'Adeles'])).toEqual([['Adele', 'Adeles']])
  })

  it('returns nothing for an empty or single-item list', () => {
    expect(findFuzzyCollisions([])).toEqual([])
    expect(findFuzzyCollisions(['Drake'])).toEqual([])
  })
})

describe('withFuzzyFlags', () => {
  it('turns fuzzy matching off for both sides of a collision, across aliases', () => {
    const entries = withFuzzyFlags([
      { id: 1, normalized: ['michaela'] },
      { id: 2, normalized: ['mike', 'michaels'] },
      { id: 3, normalized: ['madonna'] },
    ])
    expect(entries.map((e) => [e.id, e.fuzzyOk])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ])
  })

  it('ignores collisions between spellings of the same item', () => {
    const entries = withFuzzyFlags([{ id: 1, normalized: ['michaela', 'michaella'] }])
    expect(entries[0].fuzzyOk).toBe(true)
  })
})
