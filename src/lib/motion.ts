// One easing curve and two speeds for the whole game.
// UI feedback (hover, press, colour) is quick; content arriving is slow.

export const EASE = [0.22, 1, 0.36, 1] as const
export const EASE_RAISE = [0.2, 0.9, 0.3, 1.25] as const

export const T_UI = 0.15
export const T_IN = 0.7

// Things that arrive together come in one after another, 60ms apart,
// and never wait longer than eight steps.
export const STAGGER = 0.06
export const stagger = (i: number) => Math.min(i, 8) * STAGGER

export const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
}
