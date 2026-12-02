import { motion, useReducedMotion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, EASE_RAISE, T_IN, T_UI } from '../../../lib/motion'
import { heatColor, isOnTheDot, ON_THE_DOT } from '../../../lib/score'
import { useCountUp } from '../../../hooks/useCountUp'

interface BoardProps {
  guesses: Guess[]
  /** The guess whose dot is raised (hovered, focused, or just landed). */
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

const RANKS = Array.from({ length: 100 }, (_, i) => i + 1)
const ROW_STARTS = Array.from({ length: 10 }, (_, i) => i * 10 + 1)

/**
 * The 100-dot board. Ranks run left to right, top to bottom, so #100 is the
 * last dot, bottom right. Each guess drops onto its rank and warms from ink to
 * red the closer it is. Guesses outside the top 100 land off the board.
 */
export function Board({ guesses, activeIndex, onActiveChange }: BoardProps) {
  const byRank = new Map<number, number>()
  const misses: number[] = []
  guesses.forEach((g, i) => {
    if (g.isInTop100 && g.rank) byRank.set(g.rank, i)
    else misses.push(i)
  })

  const dimOthers = activeIndex !== null

  return (
    <div
      className="w-full select-none"
      onPointerLeave={() => onActiveChange(null)}
      role="group"
      aria-label="Top 100 board. Rank 100 is the last dot."
    >
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[2.25rem_minmax(0,1fr)] sm:gap-x-3">
        {/* Row labels: the first rank in each row */}
        <div className="grid grid-rows-10">
          {ROW_STARTS.map(start => (
            <span
              key={start}
              aria-hidden
              className="flex items-center justify-end font-tech-mono text-[11px] text-mute tabular sm:text-xs"
            >
              {start}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-10">
          {RANKS.map(rank => {
            const guessIndex = byRank.get(rank)
            const row = Math.floor((rank - 1) / 10)
            const col = (rank - 1) % 10
            return (
              <div key={rank} className="relative flex aspect-square items-center justify-center">
                {guessIndex === undefined ? (
                  <EmptyDot rank={rank} row={row} col={col} />
                ) : (
                  <GuessDot
                    guess={guesses[guessIndex]}
                    index={guessIndex}
                    col={col}
                    active={activeIndex === guessIndex}
                    dim={dimOthers && activeIndex !== guessIndex}
                    onActiveChange={onActiveChange}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Off the board */}
      <div className="mt-3 grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-x-2 border-t border-dashed border-line-on pt-3 sm:grid-cols-[2.25rem_minmax(0,1fr)] sm:gap-x-3">
        <span aria-hidden className="text-right font-tech-mono text-[11px] text-mute sm:text-xs">
          off
        </span>
        <div className="flex h-7 items-center gap-2">
          {misses.length === 0 ? (
            <span className="text-sm text-mute">guesses outside the top 100 land here</span>
          ) : (
            misses.map(i => (
              <MissDot
                key={i}
                guess={guesses[i]}
                index={i}
                active={activeIndex === i}
                dim={dimOthers && activeIndex !== i}
                onActiveChange={onActiveChange}
              />
            ))
          )}
        </div>
      </div>
    </div>
  )
}

function EmptyDot({ rank, row, col }: { rank: number; row: number; col: number }) {
  const isTarget = rank === 100
  const inZone = rank >= ON_THE_DOT
  // A diagonal wave from the top left, finishing on #100.
  const delay = (row + col) * 18

  if (isTarget) {
    return (
      <span
        aria-hidden
        className="dot-in relative flex h-[58%] w-[58%] items-center justify-center rounded-full border-[1.5px] border-dot"
        style={{ animationDelay: `${delay + 120}ms` }}
      >
        <span className="h-[30%] w-[30%] rounded-full bg-dot" />
      </span>
    )
  }

  return (
    <span
      aria-hidden
      className="dot-in block h-[5px] w-[5px] rounded-full sm:h-[6px] sm:w-[6px]"
      style={{
        animationDelay: `${delay}ms`,
        background: inZone
          ? 'color-mix(in oklab, var(--color-dot) 45%, var(--color-paper))'
          : 'var(--color-faint)',
      }}
    />
  )
}

interface GuessDotProps {
  guess: Guess
  index: number
  col: number
  active: boolean
  dim: boolean
  onActiveChange: (index: number | null) => void
}

function GuessDot({ guess, index, col, active, dim, onActiveChange }: GuessDotProps) {
  const reduce = useReducedMotion()
  const rank = guess.rank!
  const color = heatColor(rank)
  const onDot = isOnTheDot(rank)

  return (
    <>
      {/* One ripple when it lands */}
      {!reduce && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute h-[62%] w-[62%] rounded-full"
          style={{ border: `1.5px solid ${color}` }}
          initial={{ scale: 0.6, opacity: 0.7 }}
          animate={{ scale: 2.4, opacity: 0 }}
          transition={{ duration: T_IN, ease: EASE, delay: 0.28 }}
        />
      )}
      <motion.button
        type="button"
        aria-label={`Guess ${index + 1}: ${guess.originalTitle}, rank ${rank}`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index)}
        onClick={() => onActiveChange(active ? null : index)}
        onFocus={() => onActiveChange(index)}
        onBlur={() => onActiveChange(null)}
        className="relative z-[1] h-[62%] w-[62%] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        style={{
          background: color,
          boxShadow: onDot ? '0 0 0 2.5px var(--color-paper), 0 0 0 4px var(--color-dot)' : undefined,
        }}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: -28, scale: 0.5 }}
        animate={{ opacity: dim ? 0.35 : 1, y: 0, scale: active ? 1.12 : 1 }}
        transition={{
          opacity: { duration: T_UI, ease: EASE },
          y: { duration: 0.42, ease: EASE_RAISE },
          scale: { duration: 0.32, ease: EASE_RAISE },
        }}
      />
      <Raise active={active} col={col} guess={guess} />
    </>
  )
}

function MissDot({ guess, index, active, dim, onActiveChange }: Omit<GuessDotProps, 'col'>) {
  const reduce = useReducedMotion()
  return (
    <div className="relative flex h-6 w-6 items-center justify-center">
      <motion.button
        type="button"
        aria-label={`Guess ${index + 1}: ${guess.item}, not in the top 100`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index)}
        onClick={() => onActiveChange(active ? null : index)}
        onFocus={() => onActiveChange(index)}
        onBlur={() => onActiveChange(null)}
        className="relative h-[18px] w-[18px] cursor-pointer rounded-full border-[1.5px] border-ink outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        initial={reduce ? { opacity: 0 } : { opacity: 0, x: -10, rotate: -90 }}
        animate={{ opacity: dim ? 0.35 : 1, x: 0, rotate: 0 }}
        transition={{ duration: 0.45, ease: EASE }}
      >
        <span aria-hidden className="absolute left-1/2 top-1/2 h-[1.5px] w-[130%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
      </motion.button>
      <Raise active={active} col={4} guess={guess} />
    </div>
  )
}

/** Dark tooltip that rises above a dot, with the crowd count ticking up. */
function Raise({ active, col, guess }: { active: boolean; col: number; guess: Guess }) {
  const players = useCountUp(guess.guessCount, active)
  // Keep the tooltip on screen at the edges of the board.
  const dx = col <= 1 ? 72 - col * 28 : col >= 8 ? -72 + (9 - col) * 28 : 0
  const others = guess.guessCount - 1

  return (
    <span
      role="tooltip"
      data-on={active}
      className="raise pointer-events-none absolute bottom-[calc(100%+2px)] left-1/2 z-10 flex max-w-[15rem] flex-col items-start gap-0.5 rounded-xl bg-ink px-3 py-2 text-left text-[13px] leading-5 text-white/65 shadow-[0_6px_20px_rgb(0_0_0/0.12)]"
      style={{ ['--dx' as string]: `${dx}px` }}
    >
      <span className="flex w-full items-baseline gap-2 whitespace-nowrap">
        <strong className="font-tech-mono font-normal text-white tabular">
          {guess.isInTop100 ? `#${guess.rank}` : 'off'}
        </strong>
        <span className="truncate text-white">{guess.isInTop100 ? guess.originalTitle : guess.item}</span>
      </span>
      <span className="whitespace-nowrap">
        {others <= 0 ? (
          'you are the first to guess this'
        ) : (
          <>
            <span className="tabular text-white">{Math.max(0, players - 1).toLocaleString()}</span>{' '}
            {others === 1 ? 'other player' : 'other players'} guessed this
          </>
        )}
      </span>
    </span>
  )
}
