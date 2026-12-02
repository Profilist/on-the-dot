/**
 * The client's entry point to the shared guess matcher. All the rules live in
 * supabase/functions/_shared/matcher.ts (also used by the edge functions and
 * the content importer); this file only re-exports them for src/.
 */
import {
  matchGuess,
  normalizeTitle,
  type MatchEntry,
} from '../../supabase/functions/_shared/matcher.ts'

export {
  compactTitle,
  findFuzzyCollisions,
  matchGuess,
  normalizeTitle,
  withFuzzyFlags,
} from '../../supabase/functions/_shared/matcher.ts'
export type { MatchEntry, MatchResult } from '../../supabase/functions/_shared/matcher.ts'

/**
 * Whether a guess names this one title (or one of its aliases): exactly, or
 * by one allowed typo. Use matchGuess with the whole list when ambiguity
 * between items matters.
 */
export function isTitleMatch(guess: string, title: string, aliases: string[] = []): boolean {
  const entry: MatchEntry = {
    id: 0,
    normalized: [title, ...aliases].map(normalizeTitle),
    fuzzyOk: true,
  }
  return matchGuess(guess, [entry], new Set()).kind === 'hit'
}
