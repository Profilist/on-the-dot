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
