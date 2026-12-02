/**
 * Who this player is (an anonymous id, no accounts yet) and what we remember
 * about them between visits.
 */
import { v4 as uuidv4 } from 'uuid'
import type { TimerVariant } from '../../supabase/functions/_shared/contracts.ts'
import { assignVariant } from '../../supabase/functions/_shared/variant.ts'

/** Same key the old client used, so returning players keep their id. */
const ANON_ID_KEY = 'anonymous_user_id'
const VARIANT_KEY = 'otd-timer-variant'

let memoryId: string | null = null

/** The player's anonymous id, created on first visit. Falls back to one per page load in private mode. */
export function getAnonId(): string {
  try {
    let id = localStorage.getItem(ANON_ID_KEY)
    if (!id) {
      id = uuidv4()
      localStorage.setItem(ANON_ID_KEY, id)
    }
    return id
  } catch {
    memoryId ??= uuidv4()
    return memoryId
  }
}

/**
 * Whether this player will get the per-guess clock, before Start has said so.
 * The contract only reveals the variant with the session, so: the variant the
 * server gave this player last time (the assignment is a stable hash of the
 * id), or else the server's default 50/50 split computed the same way.
 */
export function expectedVariant(anonId: string): TimerVariant {
  try {
    const saved = localStorage.getItem(VARIANT_KEY)
    if (saved === 'timed' || saved === 'untimed') return saved
  } catch {
    /* private mode */
  }
  return assignVariant(anonId, 'split')
}

export function rememberVariant(variant: TimerVariant): void {
  try {
    localStorage.setItem(VARIANT_KEY, variant)
  } catch {
    /* private mode */
  }
}

const hintKey = (sessionId: string) => `otd-hint-${sessionId}`

/** Whether the player already asked for today's hint (it stays shown after a reload). */
export function hintWasShown(sessionId: string): boolean {
  try {
    return localStorage.getItem(hintKey(sessionId)) === '1'
  } catch {
    return false
  }
}

export function rememberHintShown(sessionId: string): void {
  try {
    localStorage.setItem(hintKey(sessionId), '1')
  } catch {
    /* private mode: shown for this visit only */
  }
}
