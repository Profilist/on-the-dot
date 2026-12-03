import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { SoundToggle } from '../../../components/SoundToggle'

interface HeaderProps {
  onOpenDaily: () => void
  /** True while a game is in progress, so a new category would throw it away. */
  inProgress: boolean
  onNewCategory: () => void
  onHelp: () => void
  /** The results page runs in a wider column; the header lines up with it. */
  wide?: boolean
  /** Days in a row played. */
  streak?: number
}

/** A plain puzzle-page header: help on the left, the mark in the middle, actions on the right. */
export function Header({ onOpenDaily, inProgress, onNewCategory, onHelp, wide = false, streak = 0 }: HeaderProps) {
  const [confirming, setConfirming] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!confirming) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setConfirming(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setConfirming(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [confirming])

  const handleNew = () => {
    if (inProgress) setConfirming(c => !c)
    else onNewCategory()
  }

  return (
    <header className="relative z-30 w-full border-b border-line bg-paper">
      <div className={`mx-auto grid h-14 grid-cols-[1fr_auto_1fr] items-center px-3 ${wide ? 'max-w-[52rem] sm:px-5' : 'max-w-[40rem]'}`}>
        <div className="flex items-center">
          <IconButton label="How to play" onClick={onHelp}>
            <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="9.5" />
              <path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.8" strokeLinecap="round" />
              <circle cx="12" cy="17" r="0.6" fill="currentColor" />
            </svg>
          </IconButton>
        </div>

        <button type="button" onClick={onOpenDaily} aria-label="Go to the daily game" className="inline-flex h-10 items-center">
          <img src="/logo.svg" alt="On the Dot" className="h-[22px] w-auto" />
        </button>

        <div ref={rootRef} className="relative flex items-center justify-end gap-1">
          {streak > 0 && (
            <span className="mr-1 inline-flex items-center gap-1 text-sm font-bold tabular" title={`${streak} day streak`} aria-label={`${streak} day streak`}>
              <svg viewBox="0 0 12 14" className="h-4 w-3.5" aria-hidden>
                <path
                  d="M6 .5c.5 2.2 2.1 3.3 3.3 4.9A5 5 0 0 1 6 13.5a5 5 0 0 1-4.9-6.1C1.5 5.6 2.6 4.7 3.3 3.6c.2 1 .7 1.8 1.5 2.2C4.6 3.6 5 1.9 6 .5Z"
                  fill="var(--color-heat-3)"
                />
              </svg>
              {streak}
            </span>
          )}
          <IconButton label="New category" onClick={handleNew}>
            <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
              <path d="M4 3v5h5" />
              <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
              <path d="M20 21v-5h-5" />
            </svg>
          </IconButton>

          <SoundToggle />

          <AnimatePresence>
            {confirming && (
              <motion.div
                role="dialog"
                aria-label="Start a new category?"
                initial={{ opacity: 0, y: -4, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: 0.18 }}
                style={{ transformOrigin: '100% 0' }}
                className="absolute right-0 top-[calc(100%+10px)] w-64 rounded-lg border border-line bg-paper p-4 text-left shadow-[0_8px_28px_rgb(0_0_0/0.14)]"
              >
                <p className="text-[15px] font-bold">Start a new category?</p>
                <p className="mt-1 text-sm text-mute">You'll lose the guesses in this game.</p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="h-9 flex-1 rounded-full border border-ink text-sm font-semibold transition-colors hover:bg-soft"
                  >
                    Keep playing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirming(false)
                      onNewCategory()
                    }}
                    className="h-9 flex-1 rounded-full bg-ink text-sm font-semibold text-white"
                  >
                    New one
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-soft"
    >
      {children}
    </button>
  )
}
