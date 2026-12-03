import { useEffect, useState } from 'react'
import { isSoundOn, onSoundChange, playReveal, setSoundOn } from '../lib/sfx'

/**
 * Sound on or off, remembered on this device. Off until it is switched on, so
 * this is the only way anyone hears anything; both games keep it in the header.
 */
export function SoundToggle() {
  const [on, setOn] = useState(isSoundOn)
  useEffect(() => onSoundChange(setOn), [])
  const toggle = () => {
    setSoundOn(!on)
    // A small confirmation that sound is on.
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
