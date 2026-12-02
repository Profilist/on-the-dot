import { useEffect, useRef, useState } from 'react'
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

/** Rolls a number from its previous value to the new one, like a scoreboard. */
export function useTicker(value: number, ms = 700): number {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(value)
  const from = useRef(value)

  useEffect(() => {
    const start = from.current
    from.current = value
    if (reduce || start === value) {
      setShown(value)
      return
    }
    let raf = 0
    const t0 = performance.now() + 350 // let the peg land first
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - t0) / ms))
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(start + (value - start) * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, ms, reduce])

  return shown
}
