import { motion, useReducedMotion } from 'framer-motion'
import type { CSSProperties } from 'react'
import type { Guess } from '../../../types/game'
import type { RevealState } from '../../../hooks/useReveal'
import { EASE, T_UI } from '../../../lib/motion'
import { heatColor, isOnTheDot, ON_THE_DOT, tierFor } from '../../../lib/score'
import { useCountUp } from '../../../hooks/useCountUp'

interface BoardProps {
  guesses: Guess[]
  /** The guess whose dot is raised (hovered, focused or tapped). */
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
  /** The reveal in progress or just finished, if any. */
  reveal: RevealState | null
}

const RANKS = Array.from({ length: 100 }, (_, i) => i + 1)
const ROW_STARTS = Array.from({ length: 10 }, (_, i) => i * 10 + 1)
const POP = [0.34, 1.56, 0.64, 1] as const

/** Pale and amber fills need dark numbers; orange and red take white. */
const isLight = (rank: number) => rank < 58

/**
 * The 100-dot board, the centre of the page. Ranks run left to right, top to
 * bottom, so #100 is the last dot. A guess is revealed by a trail that climbs
 * the board, warming as it goes, then lands on its dot.
 */
export function Board({ guesses, activeIndex, onActiveChange, reveal }: BoardProps) {
  const byRank = new Map<number, number>()
  guesses.forEach((g, i) => {
    if (g.isInTop100 && g.rank) byRank.set(g.rank, i)
  })
  const climbing = reveal && !reveal.done ? reveal.pos : 0
  const latest = guesses.length - 1
  const landed = (i: number) => !(reveal && reveal.index === i && !reveal.done)
  const bullseye = byRank.has(100) && landed(byRank.get(100)!)
  const dimOthers = activeIndex !== null

  return (
    <div
      className="relative w-full select-none"
      onPointerLeave={() => onActiveChange(null)}
      role="group"
      aria-label="Top 100 board. Rank 100 is the last dot."
    >
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[1.75rem_minmax(0,1fr)]">
        <div className="grid grid-rows-10">
          {ROW_STARTS.map(start => (
            <span
              key={start}
              aria-hidden
              className={`flex items-center justify-end font-tech-mono text-[11px] tabular transition-colors duration-200 ${
                climbing >= start ? 'text-ink' : 'text-mute'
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
            const show = guessIndex !== undefined && landed(guessIndex)
            const hop = bullseye && row === 9
            return (
              <div
                key={rank}
                className={`relative flex aspect-square items-center justify-center ${hop ? 'row-hop' : ''}`}
                style={{ animationDelay: hop ? `${80 + col * 70}ms` : undefined }}
              >
                {show ? (
                  <GuessDot
                    guess={guesses[guessIndex!]}
                    index={guessIndex!}
                    col={col}
                    latest={guessIndex === latest}
                    justLanded={reveal?.index === guessIndex && reveal.done}
                    active={activeIndex === guessIndex}
                    dim={dimOthers && activeIndex !== guessIndex}
                    onActiveChange={onActiveChange}
                  />
                ) : (
                  <EmptyDot rank={rank} row={row} col={col} trail={rank <= climbing} head={rank === climbing} hit={bullseye} />
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function EmptyDot({
  rank,
  row,
  col,
  trail,
  head,
  hit,
}: {
  rank: number
  row: number
  col: number
  trail: boolean
  head: boolean
  hit: boolean
}) {
  const delay = (row + col) * 16

  if (rank === 100) {
    return (
      <span aria-hidden className="dot-in relative flex h-[58%] w-[58%]" style={{ animationDelay: `${delay + 120}ms` }}>
        {!hit && <span className="target-ripple absolute inset-0 rounded-full border-2 border-dot" />}
        <span
          className="relative flex h-full w-full items-center justify-center rounded-full border-2 border-dot transition-colors duration-150"
          style={{ background: head ? 'var(--color-dot)' : undefined }}
        >
          <span className={`h-[30%] w-[30%] rounded-full ${head ? 'bg-paper' : 'bg-dot'}`} />
        </span>
      </span>
    )
  }

  const size = head ? 'h-[34%] w-[34%]' : trail ? 'h-[20%] w-[20%]' : 'h-[7px] w-[7px] sm:h-[8px] sm:w-[8px]'
  return (
    <span aria-hidden className="dot-in flex h-full w-full items-center justify-center" style={{ animationDelay: `${delay}ms` }}>
      <span
        className={`block rounded-full transition-[width,height,box-shadow] duration-300 ease-dot ${size}`}
        style={{
          background: trail
            ? heatColor(rank)
            : rank >= ON_THE_DOT
              ? 'color-mix(in oklab, var(--color-dot) 42%, white)'
              : 'var(--color-faint)',
          boxShadow: head ? '0 0 0 2px var(--color-paper), 0 0 0 3.5px var(--color-ink)' : undefined,
        }}
      />
    </span>
  )
}

interface GuessDotProps {
  guess: Guess
  index: number
  col: number
  latest: boolean
  justLanded: boolean
  active: boolean
  dim: boolean
  onActiveChange: (index: number | null) => void
}

function GuessDot({ guess, index, col, latest, justLanded, active, dim, onActiveChange }: GuessDotProps) {
  const reduce = useReducedMotion()
  const rank = guess.rank!
  const color = heatColor(rank)
  const onDot = isOnTheDot(rank)
  const tier = tierFor(guess)

  // Previous guesses sit plainly; the latest wears an ink ring.
  const rings = [onDot ? '0 0 0 2.5px var(--color-paper), 0 0 0 4.5px var(--color-dot)' : '']
  if (latest) rings.push(onDot ? '0 0 0 6.5px var(--color-paper), 0 0 0 8px var(--color-ink)' : '0 0 0 2.5px var(--color-paper), 0 0 0 4px var(--color-ink)')

  // Bigger moments get bigger bursts.
  const bursts = tier === 'bullseye' ? 3 : tier === 'near' ? 2 : tier === 'hot' ? 1 : tier === 'warm' ? 1 : 0

  return (
    <>
      {justLanded && !reduce && (
        <span key={`land-${index}`} aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {Array.from({ length: bursts }, (_, i) => (
            <span
              key={i}
              className="land-burst absolute h-[64%] w-[64%] rounded-full border-2"
              style={{ borderColor: color, animationDelay: `${i * 140}ms`, '--burst': `${2.2 + i * 0.7}` } as CSSProperties}
            />
          ))}
          <span
            className="float-up absolute bottom-[78%] left-1/2 z-20 whitespace-nowrap font-tech-mono text-base font-bold tabular sm:text-lg"
            style={{ color: onDot ? 'var(--color-dot)' : 'var(--color-ink)', animationDelay: '120ms' }}
          >
            +{rank}
          </span>
        </span>
      )}
      <motion.button
        type="button"
        aria-label={`Guess ${index + 1}: ${guess.originalTitle}, rank ${rank}`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index)}
        onClick={() => onActiveChange(active ? null : index)}
        onFocus={() => onActiveChange(index)}
        onBlur={() => onActiveChange(null)}
        className={`relative flex h-[64%] w-[64%] cursor-pointer items-center justify-center rounded-full font-tech-mono text-[10px] leading-none tabular outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 sm:text-xs ${
          isLight(rank) ? 'text-ink' : 'text-white'
        }`}
        style={{ background: color, boxShadow: rings.filter(Boolean).join(', ') || undefined }}
        initial={reduce ? { opacity: 0 } : { scale: 0.2, opacity: 0 }}
        animate={{ scale: active ? 1.14 : 1, opacity: dim ? 0.35 : 1 }}
        transition={{ scale: { duration: 0.45, ease: POP }, opacity: { duration: T_UI, ease: EASE } }}
      >
        {index + 1}
      </motion.button>
      <Raise active={active} col={col} guess={guess} />
    </>
  )
}

/** Tooltip above a guessed dot, with the crowd count ticking up. */
function Raise({ active, col, guess }: { active: boolean; col: number; guess: Guess }) {
  const players = useCountUp(guess.guessCount, active)
  const dx = col <= 1 ? 72 - col * 28 : col >= 8 ? -72 + (9 - col) * 28 : 0
  const others = guess.guessCount - 1

  return (
    <span
      role="tooltip"
      data-on={active}
      className="raise pointer-events-none absolute bottom-[calc(100%+4px)] left-1/2 z-30 flex max-w-[15rem] flex-col items-start gap-0.5 rounded-md bg-ink px-3 py-2 text-left text-[13px] leading-5 text-white/70"
      style={{ ['--dx' as string]: `${dx}px` }}
    >
      <span className="flex w-full items-baseline gap-2 whitespace-nowrap">
        <strong className="font-tech-mono font-normal text-white tabular">#{guess.rank}</strong>
        <span className="truncate font-semibold text-white">{guess.originalTitle}</span>
      </span>
      <span className="whitespace-nowrap">
        {others <= 0 ? (
          'You are the first to guess this'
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
