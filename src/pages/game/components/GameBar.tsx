import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, T_IN } from '../../../lib/motion'
import { MAX_GUESSES, tierColors, tierFor } from '../../../lib/score'
import { Instructions } from './Instructions'

interface GameBarProps {
  guesses: Guess[]
  /** True while a game is in progress, so a new category would throw it away. */
  inProgress: boolean
  onNewCategory: () => void
  helpOpen: boolean
  onHelpChange: (open: boolean) => void
  category: string
  /** Days in a row played. */
  streak?: number
}

/**
 * Floating pill at the top: the mark, your four guesses as coloured pips,
 * a new-category control and help. It stays put while the page changes.
 */
export function GameBar({ guesses, inProgress, onNewCategory, helpOpen, onHelpChange, category, streak = 0 }: GameBarProps) {
  const [confirming, setConfirming] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // The help sheet closes on Escape or a press anywhere outside the bar.
  useEffect(() => {
    if (!helpOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onHelpChange(false)
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onHelpChange(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [helpOpen, onHelpChange])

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
    <div ref={rootRef} className="fixed inset-x-0 top-4 z-20 mx-auto flex w-max max-w-[calc(100%-2rem)] flex-col items-center sm:top-6">
    <motion.nav
      aria-label="Game"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: T_IN, ease: EASE }}
      className="inked-sm flex items-center gap-3 whitespace-nowrap rounded-full bg-card py-1 pl-4 pr-1 sm:gap-4"
    >
      <img src="/logo.svg" alt="On the Dot" className="h-[14px] w-auto sm:h-4" />

      <div className="flex items-center gap-1.5" aria-label={`${guesses.length} of ${MAX_GUESSES} guesses used`}>
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const g = guesses[i]
          return <Pip key={i} guess={g} />
        })}
      </div>

      {streak > 0 && (
        <span
          className="hidden items-center gap-1 font-tech-mono text-sm tabular sm:inline-flex"
          title={`${streak} day streak`}
          aria-label={`${streak} day streak`}
        >
          <svg viewBox="0 0 12 14" className="h-3.5 w-3" aria-hidden>
            <path
              d="M6 1c.4 2 1.9 3.1 3 4.5A4.6 4.6 0 0 1 6 13 4.6 4.6 0 0 1 1.5 7.4C1.9 5.7 2.9 4.8 3.5 3.8c.2.9.6 1.6 1.4 2C4.7 3.8 5 2.4 6 1Z"
              fill="var(--color-hot-mark)"
              stroke="var(--color-ink)"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </svg>
          {streak}
        </span>
      )}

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
          onClick={() => onHelpChange(!helpOpen)}
          aria-expanded={helpOpen}
          aria-label="How to play"
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-sm transition-colors duration-150 ease-dot ${
            helpOpen ? 'bg-ink text-white' : 'bg-soft font-semibold hover:bg-soft-hover'
          }`}
        >
          ?
        </button>
      </div>
    </motion.nav>

    <AnimatePresence>
      {helpOpen && (
        <motion.div
          key="help"
          role="dialog"
          aria-label="How to play"
          initial={{ opacity: 0, y: -6, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.97, transition: { duration: 0.15 } }}
          transition={{ duration: 0.32, ease: [0.34, 1.56, 0.64, 1] }}
          style={{ transformOrigin: '50% 0' }}
          className="inked absolute top-[calc(100%+10px)] w-[min(24rem,calc(100vw-2rem))] whitespace-normal rounded-2xl bg-card p-4 text-sm leading-6"
        >
          <Instructions category={category} />
        </motion.div>
      )}
    </AnimatePresence>
    </div>
  )
}

function Pip({ guess }: { guess?: Guess }) {
  if (!guess) {
    return <span className="block h-3 w-3 rounded-full border-2 border-line-on" />
  }
  const tier = tierFor(guess)
  return (
    <motion.span
      initial={{ scale: 0.3 }}
      animate={{ scale: 1 }}
      transition={{ duration: 0.4, ease: [0.34, 1.56, 0.64, 1] }}
      className="relative block h-3 w-3 rounded-full border-2 border-ink"
      style={{ background: tier === 'off' ? 'var(--color-card)' : tier === 'bullseye' ? 'var(--color-dot)' : tierColors(guess).mark }}
    >
      {tier === 'off' && (
        <span className="absolute left-1/2 top-1/2 h-[2px] w-[120%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
      )}
    </motion.span>
  )
}
