import { motion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import type { RevealState } from '../../../hooks/useReveal'
import { EASE, T_UI } from '../../../lib/motion'
import { heatColor, MAX_GUESSES, tierFor, type Tier } from '../../../lib/score'

interface ResultsFeedProps {
  guesses: Guess[]
  reveal: RevealState | null
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

const POP = [0.34, 1.56, 0.64, 1] as const

const CALL: Record<Tier, string> = {
  bullseye: 'Dead on',
  near: 'On the dot',
  hot: 'Hot',
  warm: 'Warm',
  cool: 'Cool',
  famous: 'Too famous',
  off: 'Off the board',
}

/** Narrow columns on phones get the short form. */
const SHORT: Partial<Record<Tier, string>> = {
  famous: 'Famous',
  off: 'Miss',
}

/**
 * Your four results as a running strip, the way a crash game lists its last
 * rounds: each one a monospace number over a meter that shows how far it got
 * towards #100. The live one climbs while the board reveals it.
 */
export function ResultsFeed({ guesses, reveal, activeIndex, onActiveChange }: ResultsFeedProps) {
  return (
    <ol className="grid w-full grid-cols-4 gap-2.5 sm:gap-4" onPointerLeave={() => onActiveChange(null)} aria-label="Your results">
      {Array.from({ length: MAX_GUESSES }, (_, i) => {
        const guess = guesses[i]
        const live = reveal && reveal.index === i && !reveal.done ? Math.max(1, reveal.pos) : null
        return (
          <Slot
            key={i}
            index={i}
            guess={guess}
            live={live}
            isNext={i === guesses.length}
            dim={activeIndex !== null && activeIndex !== i}
            onEnter={() => guess && onActiveChange(i)}
          />
        )
      })}
    </ol>
  )
}

function Slot({
  index,
  guess,
  live,
  isNext,
  dim,
  onEnter,
}: {
  index: number
  guess?: Guess
  live: number | null
  isNext: boolean
  dim: boolean
  onEnter: () => void
}) {
  // Empty: waiting for a guess.
  if (!guess) {
    return (
      <li className="min-w-0">
        <div className={`h-1 rounded-full ${isNext ? 'bg-ink/25' : 'bg-soft'}`} />
        <p className={`mt-2 font-tech-mono text-2xl leading-none tabular sm:text-[28px] ${isNext ? 'text-ink/25' : 'text-faint'}`}>
          #—
        </p>
        <p className="mt-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-mute/60">Guess {index + 1}</p>
      </li>
    )
  }

  // Live: climbing while the board reveals it.
  if (live !== null) {
    return (
      <li className="min-w-0" aria-live="off">
        <div className="h-1 overflow-hidden rounded-full bg-soft">
          <div className="h-full rounded-full" style={{ width: `${live}%`, background: heatColor(live) }} />
        </div>
        <p className="mt-2 font-tech-mono text-2xl leading-none tabular sm:text-[28px]" style={{ color: heatColor(live) }}>
          #{live}
        </p>
        <p className="mt-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-mute">Climbing</p>
      </li>
    )
  }

  // Landed.
  const tier = tierFor(guess)
  const hit = tier !== 'off'
  const red = tier === 'near' || tier === 'bullseye'

  return (
    <motion.li
      className="min-w-0 cursor-default"
      onPointerEnter={e => e.pointerType === 'mouse' && onEnter()}
      animate={{ opacity: dim ? 0.4 : 1 }}
      transition={{ duration: T_UI, ease: EASE }}
      aria-label={`Guess ${index + 1}: ${hit ? `${guess.originalTitle}, rank ${guess.rank}` : `${guess.item}, not in the top 100`}`}
    >
      <div className="h-1 overflow-hidden rounded-full bg-soft">
        {hit && (
          <motion.div
            className="h-full rounded-full"
            style={{ background: heatColor(guess.rank!) }}
            initial={{ width: `${guess.rank}%` }}
            animate={{ width: `${guess.rank}%` }}
          />
        )}
      </div>
      <motion.p
        initial={{ scale: 1.25, opacity: 0.6 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.4, ease: POP }}
        style={{ transformOrigin: '0 60%' }}
        className={`mt-2 font-tech-mono text-2xl leading-none tabular sm:text-[28px] ${red ? 'text-dot' : hit ? 'text-ink' : 'text-mute'}`}
      >
        {hit ? `#${guess.rank}` : '✕'}
      </motion.p>
      <motion.p
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: EASE, delay: 0.1 }}
        className={`mt-1.5 truncate text-[11px] font-bold uppercase tracking-[0.08em] ${red ? 'text-dot' : hit ? 'text-ink' : 'text-mute'}`}
      >
        <span className="hidden sm:inline">{CALL[tier]}</span>
        <span className="sm:hidden">{SHORT[tier] ?? CALL[tier]}</span>
      </motion.p>
      <p className={`mt-0.5 truncate text-xs ${hit ? 'text-mute' : 'text-mute/70 line-through'}`}>
        {hit ? guess.originalTitle : guess.item}
      </p>
    </motion.li>
  )
}
