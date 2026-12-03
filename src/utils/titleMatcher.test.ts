import { describe, expect, it } from 'vitest'
import { repeatsGuess } from './titleMatcher'

const hit = (text: string, title: string) => ({ text, title })
const miss = (text: string) => ({ text, title: null })

describe('repeatsGuess', () => {
  const prior = [hit('the dark night', 'The Dark Knight'), miss('skibidi toilet'), { text: '', title: null }]

  it('names what a guess repeats, by title or by what was typed', () => {
    expect(repeatsGuess('The Dark Knight', prior)).toBe('The Dark Knight')
    expect(repeatsGuess('dark knight', prior)).toBe('The Dark Knight')
    expect(repeatsGuess('the dark night', prior)).toBe('The Dark Knight')
    expect(repeatsGuess('Skibidi Toilet', prior)).toBe('skibidi toilet')
  })

  it('lets a new guess through', () => {
    expect(repeatsGuess('Inception', prior)).toBeNull()
    expect(repeatsGuess('', prior)).toBeNull()
    expect(repeatsGuess('anything', [])).toBeNull()
  })

  it('does not block a sequel, since a digit is never a typo', () => {
    expect(repeatsGuess('Portal 2', [hit('portal', 'Portal')])).toBeNull()
    expect(repeatsGuess('Portal', [hit('portal 2', 'Portal 2')])).toBeNull()
  })

  it('ignores a timeout, which has no text', () => {
    expect(repeatsGuess('x', [{ text: '', title: null }])).toBeNull()
  })
})

describe('repeatsGuess with aliases', () => {
  const prior = [{ text: 'the dark knight', title: 'The Dark Knight', aliases: ['TDK', 'Batman 2'] }]

  it('catches an alias of something already guessed', () => {
    expect(repeatsGuess('TDK', prior)).toBe('The Dark Knight')
    expect(repeatsGuess('tdk', prior)).toBe('The Dark Knight')
  })

  it('still lets a different name through', () => {
    expect(repeatsGuess('Batman Begins', prior)).toBeNull()
  })
})
