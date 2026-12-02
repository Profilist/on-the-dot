/**
 * Settings read from the environment the Supabase runtime provides.
 */
import { GUESS_GRACE_SECONDS, GUESS_SECONDS, type TimerExperiment } from './contracts.ts'
import type { ClockConfig } from './game.ts'
import { parseTimerExperiment } from './variant.ts'

/** TIMER_EXPERIMENT: 'split' (default) | 'timed' | 'untimed'. */
export function timerExperiment(): TimerExperiment {
  return parseTimerExperiment(Deno.env.get('TIMER_EXPERIMENT'))
}

/**
 * The countdown and network grace for each guess. GUESS_SECONDS_OVERRIDE
 * shortens the countdown for local integration tests.
 */
export function clockConfig(): ClockConfig {
  const override = Number(Deno.env.get('GUESS_SECONDS_OVERRIDE'))
  return {
    guessSeconds: Number.isFinite(override) && override > 0 ? override : GUESS_SECONDS,
    graceSeconds: GUESS_GRACE_SECONDS,
  }
}

export function serviceCredentials(): { url: string; serviceRoleKey: string } {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceRoleKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (the Supabase runtime provides them).')
  }
  return { url, serviceRoleKey }
}
