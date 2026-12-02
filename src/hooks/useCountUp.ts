import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/** Counts from 0 up to `to` over `ms` while `active` is true. */
export function useCountUp(to: number, active: boolean, ms = 600): number {
  const reduce = useReducedMotion()
  const [value, setValue] = useState(active ? to : 0)

  useEffect(() => {
    if (!active) {
      setValue(0)
      return
    }
    if (reduce || to <= 1) {
      setValue(to)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      // ease-out so the last digits settle instead of snapping
      const eased = 1 - Math.pow(1 - t, 3)
      setValue(Math.round(to * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, active, ms, reduce])

  return value
}
