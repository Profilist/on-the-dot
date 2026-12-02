import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FIRST_GUESS_HEAD_START_SECONDS, GUESS_SECONDS } from '../../../../supabase/functions/_shared/contracts.ts'
import { heatColor, MAX_GUESSES, MAX_SCORE } from '../../../lib/score'
import { PITCH, TERMS } from '../../../lib/terms'

interface HelpModalProps {
  open: boolean
  onClose: () => void
  /** This player gets the per-guess clock. */
  timed: boolean
}

const SCALE: [number, string][] = [
  [12, TERMS.tooFamous],
  [38, 'Cold'],
  [62, 'Warm'],
  [82, 'Hot'],
  [95, TERMS.onTheDot],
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
            <p className="mt-1 text-xl font-medium leading-snug">{PITCH}</p>

            <ul className="mt-5 list-disc space-y-1.5 pl-5 text-base">
              <li>One top 100 a day, the same for everyone. The category appears when you start playing.</li>
              <li>
                {MAX_GUESSES} guesses. Each one lands on the board at its rank.
                {timed && <> The clock gives you <Num>{GUESS_SECONDS}</Num> seconds per guess, with <Num>{FIRST_GUESS_HEAD_START_SECONDS}</Num> extra seconds up front to read the category.</>}
              </li>
              <li>
                You score the rank you hit: <Num>#92</Num> is <Num>92</Num> points. A perfect game is <Num>{MAX_SCORE}</Num>.
              </li>
              <li>
                Famous picks sit near <Num>#1</Num> and score little. Too obscure and you're <strong>{TERMS.offTheBoard.toLowerCase()}</strong>: zero.
              </li>
              <li>
                <Num>#90</Num>–<Num>99</Num> is <strong>{TERMS.onTheDot.toLowerCase()}</strong>. Exactly <Num>#100</Num> and you've <strong>dotted</strong> it.
              </li>
              <li>Stuck? Ask for a hint about <Num>#100</Num>. Your share will show you peeked.</li>
            </ul>

            <p className="mt-6 text-base font-bold">The closer to #100, the redder</p>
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
            <p className="mt-4 text-sm text-mute">Everyone knows the answers near #1. The dot is the one most people forget.</p>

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
