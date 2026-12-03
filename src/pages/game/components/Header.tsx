import { useEffect, useState, type ReactNode } from 'react'
import { isSoundOn, onSoundChange, playReveal, setSoundOn } from '../../../lib/sfx'

interface HeaderProps {
  /** Where the mark leads. Omitted on the daily page, which is already home. */
  onOpenDaily?: () => void
  onHelp: () => void
  wide?: boolean
  /** Days in a row played. Hidden at 0 (the server doesn't expose streaks yet). */
  streak?: number
}

/**
 * A plain puzzle-page header on the game's own column: the mark on the left,
 * help and sound on the right, so its edges line up with the heading below.
 */
export function Header({ onOpenDaily, onHelp, wide = false, streak = 0 }: HeaderProps) {
  return (
    <header className="relative z-30 w-full border-b border-line bg-paper">
      <div className={`mx-auto flex h-14 items-center justify-between px-4 ${wide ? 'max-w-[52rem] sm:px-6' : 'max-w-[32rem]'}`}>
        {/* On the daily page the mark is just the mark: a click keeps you where you are. */}
        {onOpenDaily ? (
          <button type="button" onClick={onOpenDaily} aria-label="Go to the daily game" className="inline-flex h-10 items-center">
            <img src="/logo.svg" alt="On the Dot" className="h-6 w-auto" />
          </button>
        ) : (
          <span className="inline-flex h-10 items-center">
            <img src="/logo.svg" alt="On the Dot" className="h-6 w-auto" />
          </span>
        )}

        {/* The buttons are wider than their icons; the negative margin puts the icon, not the button, on the column's edge. */}
        <div className="-mr-[9px] flex items-center">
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
          <IconButton label="How to play" onClick={onHelp}>
            <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="9.5" />
              <path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.8" strokeLinecap="round" />
              <circle cx="12" cy="17" r="0.6" fill="currentColor" />
            </svg>
          </IconButton>
          <SoundToggle />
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

/** Sound on or off, remembered on this device. On by default. */
function SoundToggle() {
  const [on, setOn] = useState(isSoundOn)
  useEffect(() => onSoundChange(setOn), [])
  const toggle = () => {
    setSoundOn(!on)
    // A small confirmation that sound is back.
    if (!on) window.setTimeout(playReveal, 30)
  }
  return (
    <button
      type="button"
      aria-label="Sound"
      aria-pressed={on}
      title={on ? 'Sound on' : 'Sound off'}
      onClick={toggle}
      className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-soft"
    >
      <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" strokeWidth="1.5" />
        {on ? (
          <>
            <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
            <path d="M18.3 6.5a8 8 0 0 1 0 11" />
          </>
        ) : (
          <>
            <path d="m16 9.5 5 5" />
            <path d="m21 9.5-5 5" />
          </>
        )}
      </svg>
    </button>
  )
}
