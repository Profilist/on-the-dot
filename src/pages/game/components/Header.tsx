import type { ReactNode } from 'react'

interface HeaderProps {
  onHelp: () => void
  /** Days in a row played. Hidden at 0 (the server doesn't expose streaks yet). */
  streak?: number
}

/** A plain puzzle-page header: help on the left, the mark in the middle, the streak on the right. */
export function Header({ onHelp, streak = 0 }: HeaderProps) {
  return (
    <header className="relative z-30 w-full border-b border-line bg-paper">
      <div className="mx-auto grid h-14 max-w-[40rem] grid-cols-[1fr_auto_1fr] items-center px-3">
        <div className="flex items-center">
          <IconButton label="How to play" onClick={onHelp}>
            <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="9.5" />
              <path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.8" strokeLinecap="round" />
              <circle cx="12" cy="17" r="0.6" fill="currentColor" />
            </svg>
          </IconButton>
        </div>

        <img src="/logo.svg" alt="On the Dot" className="h-[22px] w-auto" />

        <div className="flex items-center justify-end">
          {streak > 0 && (
            <span className="mr-2 inline-flex items-center gap-1 text-sm font-bold tabular" title={`${streak} day streak`} aria-label={`${streak} day streak`}>
              <svg viewBox="0 0 12 14" className="h-4 w-3.5" aria-hidden>
                <path
                  d="M6 .5c.5 2.2 2.1 3.3 3.3 4.9A5 5 0 0 1 6 13.5a5 5 0 0 1-4.9-6.1C1.5 5.6 2.6 4.7 3.3 3.6c.2 1 .7 1.8 1.5 2.2C4.6 3.6 5 1.9 6 .5Z"
                  fill="var(--color-heat-3)"
                />
              </svg>
              {streak}
            </span>
          )}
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
