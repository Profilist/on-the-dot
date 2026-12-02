import { AnimatePresence, motion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { rarityFor, tierColors, verdictFor } from '../../../lib/score'

interface VerdictProps {
  /** The guess to call, or null to show nothing. */
  guess: Guess | null
  /** Changes on every guess so the sticker re-fires. */
  id: number
}

const POP = [0.34, 1.56, 0.64, 1] as const

/**
 * The call after each guess: an inked sticker that pops onto the top edge of
 * the board, the way a daily puzzle shows its toasts. Tier, points, rarity.
 */
export function Verdict({ guess, id }: VerdictProps) {
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-0 z-20">
      <AnimatePresence>{guess && <Sticker key={id} guess={guess} />}</AnimatePresence>
    </div>
  )
}

function Sticker({ guess }: { guess: Guess }) {
  const v = verdictFor(guess)
  const rarity = rarityFor(guess.guessCount)
  const { mark } = tierColors(guess)
  const hit = guess.isInTop100 && guess.rank
  const bullseye = v.tier === 'bullseye'

  return (
    <motion.div
      initial={{ opacity: 0, y: '0%', scale: 0.7 }}
      animate={{ opacity: 1, y: '-25%', scale: 1 }}
      exit={{ opacity: 0, y: '-80%', scale: 0.95, transition: { duration: 0.2 } }}
      transition={{ duration: 0.4, ease: POP, delay: 0.3 }}
      className="absolute left-1/2 top-0 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap"
    >
      <span
        className={`inked-sm inline-flex items-center gap-2 rounded-full py-1.5 pl-2.5 pr-3.5 ${
          bullseye ? 'bg-dot text-white' : 'bg-card text-ink'
        }`}
      >
        {hit ? (
          <span
            className="block h-3.5 w-3.5 rounded-full border-2 border-ink"
            style={{ background: bullseye ? 'var(--color-card)' : mark }}
          />
        ) : (
          <span className="relative block h-3.5 w-3.5 rounded-full border-2 border-ink">
            <span className="absolute left-1/2 top-1/2 h-[2px] w-[120%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
          </span>
        )}
        <span className="text-sm font-bold uppercase tracking-[0.06em] sm:text-[15px]">{v.label}</span>
        <span className={`font-tech-mono text-sm tabular sm:text-base ${bullseye ? 'text-white' : 'text-mute'}`}>
          +{hit ? guess.rank : 0}
        </span>
      </span>

      {hit && rarity.level >= 1 && (
        <motion.span
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: POP, delay: 0.55 }}
          className="inked-sm inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-ink sm:text-[13px]"
        >
          <Gems level={rarity.level} />
          {rarity.label}
        </motion.span>
      )}
    </motion.div>
  )
}

/** One to three diamonds: how rare the pick was. */
function Gems({ level }: { level: number }) {
  return (
    <span aria-hidden className="inline-flex gap-0.5">
      {Array.from({ length: 3 }, (_, i) => (
        <svg key={i} viewBox="0 0 10 10" className="h-2.5 w-2.5">
          <path
            d="M5 .8 9.2 5 5 9.2.8 5Z"
            fill={i < level ? 'var(--color-ink)' : 'var(--color-card)'}
            stroke="var(--color-ink)"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  )
}
