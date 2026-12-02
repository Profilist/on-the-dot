import { motion, useReducedMotion } from 'framer-motion'
import type { CSSProperties } from 'react'
import type { Guess } from '../../../types/game'
import { EASE, EASE_RAISE, T_IN, T_UI } from '../../../lib/motion'
import { heatColor, isOnTheDot, ON_THE_DOT } from '../../../lib/score'
import { useCountUp } from '../../../hooks/useCountUp'

interface BoardProps {
  guesses: Guess[]
  /** The guess whose peg is raised (hovered, focused or tapped). */
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

const RANKS = Array.from({ length: 100 }, (_, i) => i + 1)
const ROW_STARTS = Array.from({ length: 10 }, (_, i) => i * 10 + 1)

/**
 * The pegboard. Ranks run left to right, top to bottom, so #100 is the last
 * hole, bottom right. Each guess drops in as a peg at its rank and lights up
 * by how close it is. Guesses outside the top 100 roll into the tray.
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
      className="relative w-full select-none rounded-[1.5rem] bg-board p-3 ring-1 ring-board-edge
                 shadow-[0_24px_48px_-24px_rgb(0_0_0/0.55),inset_0_1px_0_rgb(255_255_255/0.07)] sm:rounded-[1.75rem] sm:p-4"
      onPointerLeave={() => onActiveChange(null)}
      role="group"
      aria-label="Top 100 board. Rank 100 is the last hole."
    >
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-1.5 sm:grid-cols-[1.75rem_minmax(0,1fr)] sm:gap-x-2">
        <div className="grid grid-rows-10">
          {ROW_STARTS.map(start => (
            <span
              key={start}
              aria-hidden
              className={`flex items-center justify-end font-tech-mono text-[10px] tabular sm:text-[11px] ${
                start === 91 ? 'text-dot/80' : 'text-board-mute'
              }`}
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
                  <Hole rank={rank} row={row} col={col} wave={bullseye} />
                ) : (
                  <Peg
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

      {/* The tray: where misses roll to */}
      <div className="mt-2 flex h-9 items-center gap-2 rounded-xl bg-black/40 px-3 shadow-[inset_0_1px_3px_rgb(0_0_0/0.6)] sm:mt-3 sm:h-10">
        <span aria-hidden className="font-tech-mono text-[10px] text-board-mute sm:text-[11px]">
          off
        </span>
        {misses.length === 0 ? (
          <span className="text-xs text-board-mute sm:text-sm">misses roll here</span>
        ) : (
          misses.map(i => (
            <MissPeg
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

function Hole({ rank, row, col, wave }: { rank: number; row: number; col: number; wave: boolean }) {
  const isTarget = rank === 100
  const inZone = rank >= ON_THE_DOT
  // Arrive in a diagonal wave from the top left, finishing on #100.
  const inDelay = (row + col) * 18
  // A bullseye ripples back out from #100.
  const waveDelay = 250 + ((9 - row) + (9 - col)) * 40

  if (isTarget) {
    return (
      <span aria-hidden className="dot-in flex h-[60%] w-[60%]" style={{ animationDelay: `${inDelay + 120}ms` }}>
        <span className="target-pulse flex h-full w-full items-center justify-center rounded-full border-[1.5px] border-dot">
          <span className="h-[30%] w-[30%] rounded-full bg-dot" />
        </span>
      </span>
    )
  }

  return (
    <span aria-hidden className="dot-in block" style={{ animationDelay: `${inDelay}ms` }}>
      <span
        className={`hole block h-[6px] w-[6px] rounded-full sm:h-[7px] sm:w-[7px] ${wave ? 'hole-wave' : ''}`}
        style={{
          animationDelay: wave ? `${waveDelay}ms` : undefined,
          background: inZone ? 'rgb(255 44 44 / 0.42)' : undefined,
        }}
      />
    </span>
  )
}

interface PegProps {
  guess: Guess
  index: number
  col: number
  active: boolean
  dim: boolean
  onActiveChange: (index: number | null) => void
}

/** Glossy, lit peg in the guess's heat colour. */
function pegStyle(color: string, onDot: boolean): CSSProperties {
  return {
    background: `radial-gradient(circle at 34% 28%, color-mix(in oklab, white 55%, ${color}) 0%, ${color} 46%, color-mix(in oklab, black 28%, ${color}) 100%)`,
    boxShadow: [
      `0 0 16px 2px color-mix(in srgb, ${color} 55%, transparent)`,
      '0 3px 6px rgb(0 0 0 / 0.5)',
      onDot ? `0 0 0 3px var(--color-board), 0 0 0 4.5px ${color}` : '',
    ]
      .filter(Boolean)
      .join(', '),
  }
}

function Peg({ guess, index, col, active, dim, onActiveChange }: PegProps) {
  const reduce = useReducedMotion()
  const rank = guess.rank!
  const color = heatColor(rank)
  const onDot = isOnTheDot(rank)

  return (
    <>
      {!reduce && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute h-[66%] w-[66%] rounded-full"
          style={{ border: `1.5px solid ${color}` }}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: [0.6, 2.6], opacity: [0.8, 0] }}
          transition={{ duration: T_IN, ease: EASE, delay: 0.32 }}
        />
      )}
      {!reduce && onDot && <Sparks color={color} big={rank === 100} />}
      <motion.button
        type="button"
        aria-label={`Guess ${index + 1}: ${guess.originalTitle}, rank ${rank}`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index)}
        onClick={() => onActiveChange(active ? null : index)}
        onFocus={() => onActiveChange(index)}
        onBlur={() => onActiveChange(null)}
        className="relative z-[1] h-[66%] w-[66%] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-board"
        style={pegStyle(color, onDot)}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: -46, scale: 1.7 }}
        animate={{ opacity: dim ? 0.3 : 1, y: 0, scale: active ? 1.15 : 1 }}
        transition={{
          opacity: { duration: T_UI, ease: EASE },
          y: { duration: 0.48, ease: EASE_RAISE },
          scale: { duration: 0.42, ease: EASE_RAISE },
        }}
      />
      <Raise active={active} col={col} guess={guess} />
    </>
  )
}

/** Sparks thrown off a peg that lands on the dot. */
function Sparks({ color, big }: { color: string; big: boolean }) {
  const n = big ? 16 : 10
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const angle = (i / n) * Math.PI * 2 + (i % 2) * 0.2
        const dist = (big ? 44 : 30) + (i % 3) * 8
        return (
          <span
            key={i}
            aria-hidden
            className="spark pointer-events-none absolute left-1/2 top-1/2 z-[2] block h-1.5 w-1.5 rounded-full"
            style={
              {
                background: i % 3 === 0 ? '#fff' : color,
                animationDelay: '380ms',
                '--sx': `${Math.cos(angle) * dist}px`,
                '--sy': `${Math.sin(angle) * dist}px`,
              } as CSSProperties
            }
          />
        )
      })}
    </>
  )
}

function MissPeg({ guess, index, active, dim, onActiveChange }: Omit<PegProps, 'col'>) {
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
        className="relative h-[18px] w-[18px] cursor-pointer rounded-full border-[1.5px] border-white/55 outline-none focus-visible:ring-2 focus-visible:ring-white"
        initial={reduce ? { opacity: 0 } : { opacity: 0, x: 160, rotate: 360 }}
        animate={{ opacity: dim ? 0.3 : 1, x: 0, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18, opacity: { duration: T_UI } }}
      >
        <span aria-hidden className="absolute left-1/2 top-1/2 h-[1.5px] w-[130%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-white/55" />
      </motion.button>
      <Raise active={active} col={4} guess={guess} />
    </div>
  )
}

/** Light tooltip that rises above a peg, with the crowd count ticking up. */
function Raise({ active, col, guess }: { active: boolean; col: number; guess: Guess }) {
  const players = useCountUp(guess.guessCount, active)
  // Keep the tooltip on screen at the edges of the board.
  const dx = col <= 1 ? 72 - col * 28 : col >= 8 ? -72 + (9 - col) * 28 : 0
  const others = guess.guessCount - 1

  return (
    <span
      role="tooltip"
      data-on={active}
      className="raise pointer-events-none absolute bottom-[calc(100%+2px)] left-1/2 z-10 flex max-w-[15rem] flex-col items-start gap-0.5 rounded-xl bg-paper px-3 py-2 text-left text-[13px] leading-5 text-mute shadow-[0_8px_24px_rgb(0_0_0/0.35)]"
      style={{ ['--dx' as string]: `${dx}px` }}
    >
      <span className="flex w-full items-baseline gap-2 whitespace-nowrap">
        <strong
          className="font-tech-mono font-normal tabular"
          style={{ color: guess.isInTop100 && guess.rank ? heatColor(guess.rank) : undefined }}
        >
          {guess.isInTop100 ? `#${guess.rank}` : 'off'}
        </strong>
        <span className="truncate text-ink">{guess.isInTop100 ? guess.originalTitle : guess.item}</span>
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
