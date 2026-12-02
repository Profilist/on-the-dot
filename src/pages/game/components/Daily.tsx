/**
 * Small pieces of the daily page: the puzzle line, the per-guess clock, the
 * countdown to the next puzzle, and plain notices for when there is nothing
 * to play.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { PuzzleInfo } from '../../../../supabase/functions/_shared/contracts.ts'
import { formatCountdown, msUntil, puzzleDateLabel, secondsShown } from '../../../lib/clock'
import { useNow } from '../../../hooks/useNow'
import { playClockTick } from '../../../lib/sfx'
import { dotName, TERMS } from '../../../lib/terms'

/**
 * The top of every daily screen, set lightly: the puzzle and date on one small
 * line (a red dot and the number, "● 12 · Tuesday, December 1"), then the title.
 */
export function PuzzleHeading({ puzzle, title, children }: { puzzle: PuzzleInfo; title: string; children?: ReactNode }) {
  const long = title.length > 22
  return (
    <>
      <p className="flex items-center text-[13px]">
        {/* The red dot stands for "Dot": ● 12 reads as Dot #12. */}
        <span aria-hidden className="mr-1.5 h-2.5 w-2.5 flex-none rounded-full bg-dot" />
        <span className="sr-only">{dotName(puzzle.puzzleNo)}</span>
        <span aria-hidden className="font-bold tabular">#{puzzle.puzzleNo}</span>
        <span className="text-mute">
          {/* A flex item drops leading spaces, so the separator carries its own margin. */}
          <span className="mx-1">·</span>
          <span className="hidden sm:inline">{puzzleDateLabel(puzzle.puzzleDate, 'long')}</span>
          <span className="sm:hidden">{puzzleDateLabel(puzzle.puzzleDate, 'short')}</span>
        </span>
      </p>
      <h1
        className={`mt-1.5 font-extrabold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] ${
          long ? 'text-[1.75rem] sm:text-[2rem]' : 'text-[2rem] sm:text-[2.5rem]'
        }`}
      >
        {title}
      </h1>
      {children}
    </>
  )
}

/**
 * The line under the title, with the #100 clue offered as a light aside
 * ("Want a hint?") rather than a button. The server only sends the clue once
 * asked, so `clue` is null until then and using it is always recorded.
 */
export function Hint({ clue, loading, onShow }: { clue: string | null; loading: boolean; onShow: () => void }) {
  return (
    <p className="mt-1.5 min-h-6 text-[15px] text-mute sm:text-base">
      <AnimatePresence mode="wait" initial={false}>
        {clue !== null ? (
          <motion.span key="clue" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
            <span className="sr-only">Hint: </span>
            Psst… <span className="text-ink">{clue}</span>
          </motion.span>
        ) : (
          <motion.span key="ask" exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            Get as close to #100 as you can.{' '}
            <button
              type="button"
              onClick={onShow}
              disabled={loading}
              aria-busy={loading}
              className="underline decoration-line decoration-dotted underline-offset-[3px] transition-colors hover:text-ink hover:decoration-ink disabled:opacity-60"
            >
              {TERMS.peek}
            </button>
          </motion.span>
        )}
      </AnimatePresence>
    </p>
  )
}

/** The #100 target, drawn like the last dot on the board. */
export function TargetDot({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <span aria-hidden className={`inline-flex flex-none items-center justify-center rounded-full border-[1.5px] border-dot ${className}`}>
      <span className="h-[34%] w-[34%] rounded-full bg-dot" />
    </span>
  )
}

/** The arc turns red once this much of the clock is left. */
const LOW_FRACTION = 0.25
/** The clock ticks, softly, only for these last seconds. */
const TICK_SECONDS = 5
const RING = 2 * Math.PI * 7

/**
 * The per-guess clock, kept small and quiet: a thin ring inside the guess
 * field that empties as time runs down, turning the dot's red for the last
 * quarter of the clock. It only shows the server's deadline (corrected for clock
 * skew); it never decides anything.
 */
export function ClockRing({
  deadline,
  offsetMs,
  totalSeconds,
  paused,
}: {
  deadline: string
  offsetMs: number
  totalSeconds: number
  /** A guess is in flight: hold the display at what it shows. */
  paused: boolean
}) {
  const now = useNow(100, !paused)
  const remainingMs = msUntil(deadline, offsetMs, now) ?? 0
  const totalMs = totalSeconds * 1000
  // The first deadline includes time to read the category with the ring held full.
  const holding = remainingMs > totalMs
  const left = Math.min(remainingMs, totalMs)
  const seconds = secondsShown(left)
  const fraction = left / totalMs
  const low = fraction <= LOW_FRACTION

  // A soft tick for each of the last few seconds, once per second.
  const ticked = useRef<number | null>(null)
  useEffect(() => {
    if (paused || holding || seconds > TICK_SECONDS || seconds < 1 || ticked.current === seconds) return
    ticked.current = seconds
    playClockTick(seconds)
  }, [seconds, paused, holding])

  return (
    <span role="timer" aria-label={`${seconds} seconds left for this guess`} title={`${seconds}s left`} className="flex">
      <svg viewBox="0 0 18 18" className="h-[18px] w-[18px] -rotate-90" aria-hidden>
        <circle cx="9" cy="9" r="7" fill="none" stroke="var(--color-line)" strokeWidth="2" />
        <circle
          cx="9"
          cy="9"
          r="7"
          fill="none"
          stroke={low ? 'var(--color-dot)' : 'var(--color-mute)'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={RING}
          strokeDashoffset={RING * (1 - fraction)}
          style={{ transition: 'stroke 0.4s ease' }}
        />
        {/* A hand on the arc's vanishing end, sweeping back to 12 o'clock (the svg is turned -90°, so that's +x here). */}
        <line
          x1="12.6"
          y1="9"
          x2="15"
          y2="9"
          stroke="var(--color-ink)"
          strokeWidth="1.2"
          strokeLinecap="round"
          transform={`rotate(${fraction * 360} 9 9)`}
        />
      </svg>
      {/* Read out only at the marks that matter, not every second. */}
      <span className="sr-only" aria-live="polite">
        {seconds === 10 || seconds === 5 ? `${seconds} seconds left` : ''}
      </span>
    </span>
  )
}

/** "Next Dot in 4:05:09". Calls onElapsed once when it reaches zero. */
export function NextPuzzleCountdown({
  endsAt,
  offsetMs,
  onElapsed,
  className = '',
}: {
  endsAt: string
  offsetMs: number
  onElapsed?: () => void
  className?: string
}) {
  const now = useNow(1000)
  const left = msUntil(endsAt, offsetMs, now) ?? 0
  const fired = useRef(false)
  useEffect(() => {
    if (left <= 0 && !fired.current) {
      fired.current = true
      onElapsed?.()
    }
  }, [left, onElapsed])

  return (
    <p className={`text-[15px] text-mute ${className}`}>
      Next Dot in <span className="font-tech-mono text-ink tabular">{formatCountdown(left)}</span>
    </p>
  )
}

/** A plain message in place of the game: a title, a line, and maybe a button. */
export function Notice({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: { label: string; onClick: () => void; busy?: boolean }
}) {
  return (
    <div className="flex flex-col items-center px-2 pt-[12vh] text-center" role="status">
      <TargetDot className="h-9 w-9" />
      <h1 className="mt-5 text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] [text-wrap:balance]">{title}</h1>
      {children && <div className="mt-2 max-w-[24rem] text-[15px] text-mute sm:text-base">{children}</div>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.busy}
          className="mt-6 h-12 w-full max-w-[16rem] rounded-full bg-ink text-[17px] font-semibold text-white transition-opacity disabled:opacity-40"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

/** One line under the input when a call failed but the game can go on. */
export function InlineError({ message, onRetry, retryLabel = 'Try again' }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <p role="alert" className="mt-2 text-center text-sm text-mute">
      {message}
      {onRetry && (
        <>
          {' '}
          <button type="button" onClick={onRetry} className="link font-semibold text-ink">
            {retryLabel}
          </button>
        </>
      )}
    </p>
  )
}
