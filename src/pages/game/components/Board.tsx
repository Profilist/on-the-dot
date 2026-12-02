import { motion, useReducedMotion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, T_UI } from '../../../lib/motion'
import { ON_THE_DOT, tierColors, tierFor } from '../../../lib/score'
import { useCountUp } from '../../../hooks/useCountUp'

interface BoardProps {
  guesses: Guess[]
  /** The guess whose cell is raised (hovered, focused or tapped). */
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

const RANKS = Array.from({ length: 100 }, (_, i) => i + 1)
const POP = [0.34, 1.56, 0.64, 1] as const

/**
 * The board, set like a printed puzzle: a 10x10 grid, ranks left to right and
 * top to bottom, so #100 is the last square. Row starts carry a small number
 * in the corner the way crossword squares do. A guess fills its square with
 * its tier's colour; misses go in the tray under the grid.
 */
export function Board({ guesses, activeIndex, onActiveChange }: BoardProps) {
  const byRank = new Map<number, number>()
  const misses: number[] = []
  guesses.forEach((g, i) => {
    if (g.isInTop100 && g.rank) byRank.set(g.rank, i)
    else misses.push(i)
  })
  const bullseye = byRank.has(100)
  const dimOthers = activeIndex !== null

  return (
    <div
      className="inked relative w-full select-none rounded-2xl bg-card"
      onPointerLeave={() => onActiveChange(null)}
      role="group"
      aria-label="Top 100 board. Rank 100 is the last square."
    >
      <div className="grid grid-cols-10">
        {RANKS.map(rank => {
          const guessIndex = byRank.get(rank)
          const row = Math.floor((rank - 1) / 10)
          const col = (rank - 1) % 10
          return (
            <Cell
              key={rank}
              rank={rank}
              row={row}
              col={col}
              guess={guessIndex === undefined ? undefined : guesses[guessIndex]}
              index={guessIndex}
              active={guessIndex !== undefined && activeIndex === guessIndex}
              dim={guessIndex !== undefined && dimOthers && activeIndex !== guessIndex}
              hop={bullseye && row === 9}
              onActiveChange={onActiveChange}
            />
          )
        })}
      </div>

      {/* The tray: where misses go */}
      <div className="flex h-10 items-center gap-2 border-t-[2.5px] border-ink px-3 sm:h-11">
        <span aria-hidden className="font-tech-mono text-[11px] text-mute sm:text-xs">
          off
        </span>
        {misses.length === 0 ? (
          <span className="text-xs text-mute sm:text-sm">misses land here</span>
        ) : (
          misses.map(i => (
            <MissMark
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
  )
}

interface CellProps {
  rank: number
  row: number
  col: number
  guess?: Guess
  index?: number
  active: boolean
  dim: boolean
  hop: boolean
  onActiveChange: (index: number | null) => void
}

function Cell({ rank, row, col, guess, index, active, dim, hop, onActiveChange }: CellProps) {
  const reduce = useReducedMotion()
  const inZone = rank >= ON_THE_DOT
  const isTarget = rank === 100
  const colors = guess ? tierColors(guess) : undefined
  const bullseye = guess && tierFor(guess) === 'bullseye'
  // Corner numbers: the start of each row, #100, and any square you filled.
  const corner = col === 0 || isTarget || guess

  const lines = `${col < 9 ? 'border-r' : ''} ${row < 9 ? 'border-b' : ''}`
  // Round the two top corners to sit inside the board's outline.
  const corners = rank === 1 ? 'rounded-tl-[13px]' : rank === 10 ? 'rounded-tr-[13px]' : ''

  return (
    <div
      className={`relative flex aspect-square items-center justify-center border-line ${lines} ${corners} ${hop ? 'row-hop' : ''}`}
      style={{
        background: inZone ? '#fff4f2' : undefined,
        animationDelay: hop ? `${300 + col * 55}ms` : undefined,
      }}
    >
      {/* The tier fill sweeps in under the mark */}
      {guess && (
        <motion.span
          aria-hidden
          className="absolute inset-0 rounded-[inherit]"
          style={{ background: colors!.fill }}
          initial={{ opacity: 0 }}
          animate={{ opacity: dim ? 0.45 : 1 }}
          transition={{ duration: 0.25, ease: EASE, delay: dim ? 0 : 0.12 }}
        />
      )}

      {corner && (
        <span
          aria-hidden
          className={`absolute left-[3px] top-[1px] z-[1] font-tech-mono text-[8px] leading-none tabular sm:left-1 sm:top-[3px] sm:text-[10px] ${
            bullseye ? 'text-white' : guess ? 'text-ink' : isTarget ? 'text-dot' : 'text-mute'
          }`}
        >
          {rank}
        </span>
      )}

      {guess ? (
        <>
          {!reduce && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute z-[1] mt-[14%] h-[42%] w-[42%] rounded-full border-2 border-ink"
              initial={{ scale: 1, opacity: 0.8 }}
              animate={{ scale: 2.3, opacity: 0 }}
              transition={{ duration: 0.55, ease: EASE, delay: 0.2 }}
            />
          )}
          <motion.button
            type="button"
            aria-label={`Guess ${index! + 1}: ${guess.originalTitle}, rank ${rank}`}
            onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index!)}
            onClick={() => onActiveChange(active ? null : index!)}
            onFocus={() => onActiveChange(index!)}
            onBlur={() => onActiveChange(null)}
            className="relative z-[2] mt-[14%] h-[42%] w-[42%] cursor-pointer rounded-full border-2 border-ink outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
            style={{ background: bullseye ? 'var(--color-card)' : colors!.mark }}
            initial={reduce ? { opacity: 0 } : { scale: 0, opacity: 0 }}
            animate={{ scale: active ? 1.18 : 1, opacity: dim ? 0.45 : 1 }}
            transition={{ scale: { duration: 0.4, ease: POP }, opacity: { duration: T_UI } }}
          />
          <Raise active={active} col={col} guess={guess} />
        </>
      ) : isTarget ? (
        <span
          aria-hidden
          className="dot-in flex h-[48%] w-[48%] items-center justify-center rounded-full border-2 border-dot"
          style={{ animationDelay: `${(row + col) * 16 + 120}ms` }}
        >
          <span className="h-[32%] w-[32%] rounded-full bg-dot" />
        </span>
      ) : (
        <span
          aria-hidden
          className="dot-in block h-[5px] w-[5px] rounded-full sm:h-[6px] sm:w-[6px]"
          style={{
            animationDelay: `${(row + col) * 16}ms`,
            background: inZone ? 'rgb(255 44 44 / 0.45)' : 'var(--color-faint)',
          }}
        />
      )}
    </div>
  )
}

function MissMark({
  guess,
  index,
  active,
  dim,
  onActiveChange,
}: {
  guess: Guess
  index: number
  active: boolean
  dim: boolean
  onActiveChange: (index: number | null) => void
}) {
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
        className="relative h-[18px] w-[18px] cursor-pointer rounded-full border-2 border-ink bg-card outline-none focus-visible:ring-2 focus-visible:ring-ink"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.6 }}
        animate={{ opacity: dim ? 0.4 : 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: POP, opacity: { duration: T_UI } }}
      >
        <span aria-hidden className="absolute left-1/2 top-1/2 h-[2px] w-[120%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
      </motion.button>
      <Raise active={active} col={4} guess={guess} />
    </div>
  )
}

/** Inked tooltip that pops above a square, with the crowd count ticking up. */
function Raise({ active, col, guess }: { active: boolean; col: number; guess: Guess }) {
  const players = useCountUp(guess.guessCount, active)
  // Keep the tooltip on screen at the edges of the board.
  const dx = col <= 1 ? 72 - col * 28 : col >= 8 ? -72 + (9 - col) * 28 : 0
  const others = guess.guessCount - 1

  return (
    <span
      role="tooltip"
      data-on={active}
      className="raise inked-sm pointer-events-none absolute bottom-[calc(100%+4px)] left-1/2 z-10 flex max-w-[15rem] flex-col items-start gap-0.5 rounded-xl bg-card px-3 py-2 text-left text-[13px] leading-5 text-mute"
      style={{ ['--dx' as string]: `${dx}px` }}
    >
      <span className="flex w-full items-baseline gap-2 whitespace-nowrap">
        <strong className="font-tech-mono font-normal text-ink tabular">
          {guess.isInTop100 ? `#${guess.rank}` : 'off'}
        </strong>
        <span className="truncate font-medium text-ink">{guess.isInTop100 ? guess.originalTitle : guess.item}</span>
      </span>
      <span className="whitespace-nowrap">
        {others <= 0 ? (
          'you are the first to guess this'
        ) : (
          <>
            <span className="tabular text-ink">{Math.max(0, players - 1).toLocaleString()}</span>{' '}
            {others === 1 ? 'other player' : 'other players'} guessed this
          </>
        )}
      </span>
    </span>
  )
}
