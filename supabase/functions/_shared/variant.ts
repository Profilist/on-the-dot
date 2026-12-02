/**
 * Timer A/B assignment. Pure, so vitest can import it.
 */
import type { TimerExperiment, TimerVariant } from './contracts.ts'

/** FNV-1a (32-bit) over the UTF-16 code units. Stable across runtimes and deploys. */
export function stableHash(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

/** 'split' halves players by a stable hash of their anonymous id; the others force a variant. */
export function assignVariant(anonId: string, experiment: TimerExperiment): TimerVariant {
  if (experiment === 'timed' || experiment === 'untimed') return experiment
  return stableHash(anonId) % 2 === 0 ? 'timed' : 'untimed'
}

/** Parses the TIMER_EXPERIMENT env var; anything unset or unknown is 'split'. */
export function parseTimerExperiment(raw: string | undefined | null): TimerExperiment {
  const value = raw?.trim().toLowerCase()
  return value === 'timed' || value === 'untimed' ? value : 'split'
}
