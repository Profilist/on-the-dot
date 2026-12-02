import { motion } from 'framer-motion'
import { EASE, T_IN } from '../lib/motion'

interface DottedBackgroundProps {
  color?: string
  dotSize?: number
  spacing?: number
  opacity?: number
  /** Clear the dots out of the middle of the page so content sits on plain paper. */
  fade?: boolean
}

export function DottedBackground({
  color = '#FF2C2C',
  dotSize = 2,
  spacing = 40,
  opacity = 0.1,
  fade = false,
}: DottedBackgroundProps) {
  const mask = fade
    ? 'linear-gradient(to right, black 0, transparent calc(50% - 15rem), transparent calc(50% + 15rem), black 100%)'
    : undefined

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0"
      initial={{ opacity: 0 }}
      animate={{ opacity }}
      transition={{ duration: T_IN, ease: EASE }}
      style={{
        backgroundImage: `radial-gradient(${color} ${dotSize}px, transparent ${dotSize}px)`,
        backgroundSize: `${spacing}px ${spacing}px`,
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    />
  )
}
