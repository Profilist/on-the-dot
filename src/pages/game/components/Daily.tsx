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
import { dotName, TERMS } from '../../../lib/terms'

/**
 * The top of every daily screen: a small label ("DOT #12 · TUESDAY, DECEMBER 1",
 * short date on phones) set like the list headers, then the title.
 */
export function PuzzleHeading({ puzzle, title, children }: { puzzle: PuzzleInfo; title: string; children?: ReactNode }) {
  const long = title.length > 24
  return (
    <>
      <p className="text-[12px] font-semibold uppercase leading-none tracking-[0.08em] text-mute">
        <span className="text-ink">{dotName(puzzle.puzzleNo)}</span>
        <span aria-hidden className="mx-1">
          ·
        </span>
        <span className="hidden sm:inline">{puzzleDateLabel(puzzle.puzzleDate, 'long')}</span>
        <span className="sm:hidden">{puzzleDateLabel(puzzle.puzzleDate, 'short')}</span>
      </p>
      <h1
        className={`mt-2.5 font-extrabold leading-[1.1] tracking-[-0.014em] [text-wrap:balance] ${
          long ? 'text-[1.625rem] sm:text-[2.125rem]' : 'text-[2rem] sm:text-[2.5rem]'
        }`}
      >
        {title}
      </h1>
      {children}
    </>
  )
}

/**
 * The anchor clue, kept behind a button: some players want the help, some
 * would rather go in blind. The server only sends the clue once asked, so
 * `clue` is null until then and using it is always recorded.
 */
export function Hint({ clue, loading, onShow }: { clue: string | null; loading: boolean; onShow: () => void }) {
  const shown = clue !== null
  return (
    <div className="mt-3 flex min-h-8 items-center">
      <AnimatePresence mode="wait" initial={false}>
        {shown ? (
          <motion.p
            key="clue"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="flex items-start gap-2 text-[15px] font-medium leading-snug text-ink sm:text-base"
          >
            <TargetDot className="mt-[2px] h-4 w-4 sm:mt-[3px]" />
            <span>
              <span className="sr-only">Peek: </span>
              {clue}
            </span>
          </motion.p>
        ) : (
          <motion.button
            key="button"
            type="button"
            onClick={onShow}
            disabled={loading}
            aria-busy={loading}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            className="inline-flex h-8 items-center gap-2 rounded-full border border-line pl-2.5 pr-3.5 text-[14px] font-semibold text-ink transition-colors hover:bg-soft disabled:opacity-60"
          >
            <TargetDot className="h-3.5 w-3.5" />
            {TERMS.peek}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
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

const LOW_SECONDS = 10

/**
 * The per-guess clock: a bar that empties and the seconds left. It only shows
 * the server's deadline (corrected for clock skew); it never decides anything.
 */
export function GuessClock({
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
  const left = msUntil(deadline, offsetMs, now) ?? 0
  const seconds = secondsShown(left)
  const fraction = Math.min(1, left / (totalSeconds * 1000))
  const low = seconds <= LOW_SECONDS

  return (
    <div className="mt-2.5 flex items-center gap-3" role="timer" aria-label={`${seconds} seconds left for this guess`}>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-soft">
        <div
          className="h-full rounded-full"
          style={{ width: `${fraction * 100}%`, background: low ? 'var(--color-dot)' : 'var(--color-ink)' }}
        />
      </div>
      <span className={`w-9 text-right font-tech-mono text-[15px] tabular ${low ? 'text-dot' : 'text-ink'}`}>{seconds}s</span>
      {/* Read out only at the marks that matter, not every second. */}
      <span className="sr-only" aria-live="polite">
        {seconds === 10 || seconds === 5 ? `${seconds} seconds left` : ''}
      </span>
    </div>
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
