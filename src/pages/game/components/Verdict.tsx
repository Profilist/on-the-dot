import { AnimatePresence, motion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { heatColor, rarityFor, verdictFor } from '../../../lib/score'

interface VerdictProps {
  /** The guess to call, or null to show nothing. */
  guess: Guess | null
  /** Changes on every guess so the stamp re-fires. */
  id: number
}

/**
 * The call after each guess, stamped onto the top edge of the board like a
 * toast in any daily game: how hot it was, the points, and how rare the pick.
 */
export function Verdict({ guess, id }: VerdictProps) {
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center">
      <AnimatePresence>
        {guess && <Stamp key={id} guess={guess} />}
      </AnimatePresence>
    </div>
  )
}

function Stamp({ guess }: { guess: Guess }) {
  const v = verdictFor(guess)
  const rarity = rarityFor(guess.guessCount)
  const hit = guess.isInTop100 && guess.rank
  const color = hit ? heatColor(guess.rank!) : 'var(--color-ink)'
  const big = v.tone === 'bullseye' || v.tone === 'dot'
  // Yellow and grey pegs are light; their stamp needs dark text.
  const light = v.tone === 'cold' || v.tone === 'cool' || v.tone === 'warm'

  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.55, rotate: -8 }}
      animate={{ opacity: 1, y: '-38%', scale: big ? 1.08 : 1, rotate: v.tone === 'off' ? 0 : -2 }}
      exit={{ opacity: 0, y: '-90%', scale: 0.9, transition: { duration: 0.3 } }}
      transition={{ type: 'spring', stiffness: 520, damping: 22, delay: 0.38 }}
      className="absolute left-1/2 top-0 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap"
    >
      <span
        className={`inline-flex items-baseline gap-2 rounded-full px-4 py-1.5 shadow-[0_10px_24px_-8px_rgb(0_0_0/0.45)] ring-2 ring-paper ${
          light ? 'text-ink' : 'text-white'
        }`}
        style={{ background: color }}
      >
        <span className="text-sm font-semibold uppercase tracking-[0.08em] sm:text-base">{v.label}</span>
        {hit ? (
          <span className="font-tech-mono text-base tabular sm:text-lg">+{guess.rank}</span>
        ) : (
          <span className="font-tech-mono text-base sm:text-lg">+0</span>
        )}
      </span>
      {hit && rarity.level >= 1 && (
        <motion.span
          initial={{ opacity: 0, x: -6, scale: 0.8 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 24, delay: 0.62 }}
          className="inline-flex items-center gap-1 rounded-full bg-paper px-2.5 py-1 text-xs font-medium text-ink shadow-[0_6px_16px_-6px_rgb(0_0_0/0.4)] sm:text-sm"
        >
          <RarityGems level={rarity.level} />
          {rarity.label}
        </motion.span>
      )}
    </motion.div>
  )
}

/** One to three little diamonds, Krillion-style rarity at a glance. */
function RarityGems({ level }: { level: number }) {
  return (
    <span aria-hidden className="inline-flex gap-px">
      {Array.from({ length: 3 }, (_, i) => (
        <svg key={i} viewBox="0 0 8 8" className={`h-2 w-2 ${i < level ? 'text-[#7b5cff]' : 'text-faint'}`}>
          <path d="M4 0 8 4 4 8 0 4Z" fill="currentColor" />
        </svg>
      ))}
    </span>
  )
}
