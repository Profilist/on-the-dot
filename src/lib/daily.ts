import type { Category } from '../hooks/useSupabase'

/** The first day of On the Dot, counted as puzzle No. 1. */
const LAUNCH = new Date(2025, 0, 1)

/** Today's puzzle number, by local calendar day. */
export function challengeNumber(today = new Date()): number {
  const start = Date.UTC(LAUNCH.getFullYear(), LAUNCH.getMonth(), LAUNCH.getDate())
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.floor((now - start) / 86_400_000) + 1
}

/** e.g. "Tuesday, December 1" */
export function longDate(today = new Date()): string {
  return today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

/** e.g. "Dec 1" */
export function shortDate(today = new Date()): string {
  return today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** What one entry in each category is called, for the input's placeholder. */
const NOUNS: Record<Category, string> = {
  'grossing movies': 'a movie',
  'most streamed songs': 'a song',
  'most followed instagram accounts': 'an Instagram account',
  'most visited countries': 'a country',
  'espn athletes': 'an athlete',
  'most popular boy names': "a boy's name",
  'most popular girl names': "a girl's name",
  'companies by market cap': 'a company',
  'most common words': 'a word',
  'video games': 'a video game',
  'most streamed artists': 'an artist',
  universities: 'a university',
  'most popular anime': 'an anime',
  'most populated cities': 'a city',
  'largest subreddits': 'a subreddit',
}

export function placeholderFor(category: Category): string {
  return `Enter ${NOUNS[category] ?? 'a guess'}…`
}
