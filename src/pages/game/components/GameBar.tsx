import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, T_IN } from '../../../lib/motion'
import { heatColor, MAX_GUESSES } from '../../../lib/score'

interface GameBarProps {
  guesses: Guess[]
  /** True while a game is in progress, so a new category would throw it away. */
  inProgress: boolean
  onNewCategory: () => void
  helpOpen: boolean
  onToggleHelp: () => void
}

/**
 * Floating pill at the top: the mark, your four guesses as coloured pips,
 * a new-category control and help. It stays put while the page changes.
 */
export function GameBar({ guesses, inProgress, onNewCategory, helpOpen, onToggleHelp }: GameBarProps) {
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (!confirming) return
    const t = setTimeout(() => setConfirming(false), 3000)
    return () => clearTimeout(t)
  }, [confirming])

  const handleNew = () => {
    if (inProgress && !confirming) {
      setConfirming(true)
      return
    }
    setConfirming(false)
    onNewCategory()
  }

  return (
    <motion.nav
      aria-label="Game"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: T_IN, ease: EASE }}
      className="fixed inset-x-0 top-4 z-20 mx-auto flex w-max max-w-[calc(100%-2rem)] items-center gap-3 whitespace-nowrap rounded-full border border-line bg-paper/90 py-1 pl-4 pr-1 backdrop-blur-md sm:top-6 sm:gap-5"
    >
      <img src="/logo.svg" alt="On the Dot" className="h-[14px] w-auto sm:h-4" />

      <div className="flex items-center gap-1.5" aria-label={`${guesses.length} of ${MAX_GUESSES} guesses used`}>
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const g = guesses[i]
          return <Pip key={i} guess={g} />
        })}
      </div>

      <div className="flex items-center">
        <button
          type="button"
          onClick={handleNew}
          className="relative inline-flex h-8 items-center gap-1.5 overflow-hidden rounded-full px-3 text-sm transition-colors duration-150 ease-dot hover:bg-soft"
        >
          <svg viewBox="0 0 14 14" className="h-3.5 w-3.5 flex-none" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 7a5 5 0 0 1-8.6 3.5M2 7a5 5 0 0 1 8.6-3.5" />
            <path d="M10.8 1.2v2.4H8.4M3.2 12.8v-2.4h2.4" />
          </svg>
          <span className="inline-grid">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={confirming ? 'sure' : 'new'}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.3, ease: EASE }}
                className={confirming ? 'text-dot' : undefined}
              >
                {confirming ? 'lose this game?' : <><span className="hidden sm:inline">new </span>category</>}
              </motion.span>
            </AnimatePresence>
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleHelp}
          aria-expanded={helpOpen}
          aria-label="How to play"
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-sm transition-colors duration-150 ease-dot ${
            helpOpen ? 'bg-ink text-white' : 'bg-soft hover:bg-soft-hover'
          }`}
        >
          ?
        </button>
      </div>
    </motion.nav>
  )
}

function Pip({ guess }: { guess?: Guess }) {
  if (!guess) {
    return <span className="block h-2.5 w-2.5 rounded-full border border-line-on" />
  }
  if (!guess.isInTop100 || !guess.rank) {
    return (
      <motion.span
        initial={{ scale: 0.4 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.32, ease: EASE }}
        className="relative block h-2.5 w-2.5 rounded-full border border-ink"
      >
        <span className="absolute left-1/2 top-1/2 h-px w-[140%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
      </motion.span>
    )
  }
  return (
    <motion.span
      initial={{ scale: 0.4 }}
      animate={{ scale: 1 }}
      transition={{ duration: 0.32, ease: EASE }}
      className="block h-2.5 w-2.5 rounded-full"
      style={{ background: heatColor(guess.rank) }}
    />
  )
}
