import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { GUESS_SECONDS } from '../../../../supabase/functions/_shared/contracts.ts'
import { heatColor, MAX_GUESSES, MAX_SCORE } from '../../../lib/score'

interface HelpModalProps {
  open: boolean
  onClose: () => void
  /** This player gets the per-guess clock. */
  timed: boolean
}

const SCALE: [number, string][] = [
  [12, 'Too famous'],
  [38, 'Cool'],
  [62, 'Warm'],
  [82, 'Hot'],
  [95, 'On the dot'],
]

/** "How to play", as a puzzle page shows it: a card over the board, opened on your first visit. */
export function HelpModal({ open, onClose, timed }: HelpModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="help"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-white/70 p-4"
          onPointerDown={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative max-h-[calc(100dvh-2rem)] w-full max-w-[30rem] overflow-y-auto rounded-lg bg-paper px-6 pb-6 pt-8 shadow-[0_6px_32px_rgb(0_0_0/0.18)] sm:px-8"
          >
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-soft"
            >
              ✕
            </button>

            <h2 id="help-title" className="text-[28px] font-extrabold leading-tight tracking-[-0.01em]">
              How To Play
            </h2>
            <p className="mt-1 text-xl font-medium leading-snug">Name something in the top 100, as close to #100 as you can.</p>

            <ul className="mt-5 list-disc space-y-1.5 pl-5 text-base">
              <li>One new list a day. The category is a secret until you press Start.</li>
              <li>
                You get {MAX_GUESSES} guesses{timed ? <>, <Num>{GUESS_SECONDS}</Num> seconds each</> : null}.
              </li>
              <li>Each guess lands on the board at its rank.</li>
              <li>
                Your score is your ranks added up. A perfect game is <Num>{MAX_SCORE}</Num>.
              </li>
              <li>
                Anything from <Num>#90</Num> up is <strong>on the dot</strong>.
              </li>
              <li>Stuck? Show the hint for a clue about <Num>#100</Num>.</li>
            </ul>

            <p className="mt-6 text-base font-bold">The closer, the redder</p>
            <div className="mt-3 grid grid-cols-5 gap-1 text-center">
              {SCALE.map(([rank, label]) => (
                <div key={rank} className="flex flex-col items-center gap-1.5">
                  <span
                    className="block h-6 w-6 rounded-full"
                    style={{
                      background: heatColor(rank),
                      boxShadow: rank >= 90 ? '0 0 0 2px var(--color-paper), 0 0 0 3.5px var(--color-dot)' : undefined,
                    }}
                  />
                  <span className="text-xs leading-tight text-mute">{label}</span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm text-mute">The most famous answers sit near #1. The deeper the cut, the closer you get.</p>

            <div className="mt-6 border-t border-line pt-4 text-sm text-mute">
              © 2025 11213Labs ·{' '}
              <a className="link" href="https://x.com/larrisx" target="_blank" rel="noopener noreferrer">
                x
              </a>{' '}
              ·{' '}
              <a className="link" href="https://www.linkedin.com/in/dnlwu" target="_blank" rel="noopener noreferrer">
                linkedin
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Num({ children }: { children: ReactNode }) {
  return <span className="font-tech-mono">{children}</span>
}
