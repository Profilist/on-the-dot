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

/** The part of a guess this needs: what was typed, and what it matched. */
export interface PriorGuess {
  text: string
  title: string | null
}

/**
 * The name this guess repeats, or null if it is new.
 *
 * The server counts a repeat as a used guess, so the field stops one before it
 * is sent. A guess is a repeat of a hit by its canonical title ("dark night"
 * repeats The Dark Knight) and of anything by the text that was typed for it,
 * so a miss cannot be typed twice either. Matching is the same strict rule the
 * server uses, which never reads a digit as a typo, so "Portal 2" is still a
 * new guess after "Portal".
 *
 * Aliases live on the server, so an alias of something already guessed
 * ("TDK" after The Dark Knight) still gets through to be counted there.
 */
export function repeatsGuess(guess: string, prior: readonly PriorGuess[]): string | null {
  for (const g of prior) {
    for (const name of [g.title, g.text]) {
      if (name && isTitleMatch(guess, name)) return g.title ?? g.text
    }
  }
  return null
}
