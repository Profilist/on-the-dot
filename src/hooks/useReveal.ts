import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

export interface RevealState {
  /** Which guess is being revealed. */
  index: number
  /** The rank the counter has climbed to so far (1 to 100). */
  pos: number
  /** True once the counter has landed. */
  done: boolean
}

/**
 * Reveals a guess the way a crash game reveals a round: a counter climbs
 * from #1 towards the guess's rank, slowing as it nears the end so the last
 * few ranks build a little suspense, then lands. A miss busts at once.
 */
export function useReveal(trigger: { id: number; index: number; to: number } | null): RevealState | null {
  const reduce = useReducedMotion()
  const [state, setState] = useState<RevealState | null>(null)

  useEffect(() => {
    if (!trigger) {
      setState(null)
      return
    }
    const { index, to } = trigger
    // A miss doesn't climb: it busts on the spot.
    if (reduce || to <= 0) {
      setState({ index, pos: to, done: true })
      return
    }
    // Longer climbs take longer, but never drag.
    const duration = 380 + to * 5.5
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      // Quick off the line, easing into the landing.
      const eased = 1 - Math.pow(1 - t, 2.6)
      const pos = Math.max(1, Math.round(to * eased))
      setState({ index, pos, done: t >= 1 })
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    setState({ index, pos: 1, done: false })
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [trigger, reduce])

  return state
}
