import { motion } from 'framer-motion'
import { EASE, T_IN } from '../lib/motion'

/**
 * The page's paper: a faint, even grid of ink dots, like the 100-dot board
 * stretched to the edges. The same on every screen, never faded or masked, so
 * it reads as a deliberate surface rather than a stray texture. The board sits
 * on a clearing of plain paper (see Board), so the two never compete.
 */
export function DottedBackground() {
  return (
    <motion.div
      aria-hidden
      className="dot-paper pointer-events-none fixed inset-0 z-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: T_IN, ease: EASE }}
    />
  )
}
