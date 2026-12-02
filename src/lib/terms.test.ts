import { describe, expect, it } from 'vitest'
import { dotName, guessPrompt } from './terms'

describe('guessPrompt', () => {
  it('names the category', () => {
    expect(guessPrompt('company', true)).toBe('Name a company…')
    expect(guessPrompt('company', false)).toBe('Name another company…')
  })
  it('picks the article by sound', () => {
    expect(guessPrompt('anime', true)).toBe('Name an anime…')
    expect(guessPrompt('artist', true)).toBe('Name an artist…')
    expect(guessPrompt('university', true)).toBe('Name a university…')
    expect(guessPrompt('hour', true)).toBe('Name an hour…')
    expect(guessPrompt('streamer', true)).toBe('Name a streamer…')
  })
  it('falls back when the category has no noun', () => {
    expect(guessPrompt(null, true)).toBe('Name something on the list…')
    expect(guessPrompt('  ', false)).toBe('Name another…')
  })
})

describe('dotName', () => {
  it('is the puzzle name players say', () => expect(dotName(142)).toBe('Dot #142'))
})
