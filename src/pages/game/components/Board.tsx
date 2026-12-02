import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import type { CategoryInfo, GuessResult } from '../../../../supabase/functions/_shared/contracts.ts'
import { EASE, T_UI } from '../../../lib/motion'
import { heatColor, hitRank, isOnTheDot, isRareFind, ON_THE_DOT, verdictFor } from '../../../lib/score'
import { formatPercent, hitLine, metricText } from '../../../lib/metric'
import { useCountUp } from '../../../hooks/useCountUp'
import { TERMS } from '../../../lib/terms'
import { ConstellationLines } from './Constellation'

type Guess = GuessResult
type MetricCategory = Pick<CategoryInfo, 'metricLabel' | 'metricFormat'>

interface BoardProps {
  guesses: Guess[]
  /** How the list's numbers are written ("6.8M followers"). */
  category: MetricCategory
  /** The guess whose dot is raised (hovered, focused or tapped). */
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
  /**
   * Share of today's players who hit each rank (index 0 is #1), once the game
   * is over. With it, hovering any empty dot says how many found that rank;
   * the name stays hidden.
   */
  foundByRank?: number[] | null
  /** The guess to call out in a toast, and an id that changes per guess. */
  toast: { id: number; guess: Guess } | null
  /** Join the hits in the order played: the finished board as your constellation. */
  constellation?: boolean
}

const RANKS = Array.from({ length: 100 }, (_, i) => i + 1)
const ROW_STARTS = Array.from({ length: 10 }, (_, i) => i * 10 + 1)
const POP = [0.34, 1.56, 0.64, 1] as const
const TOOLTIP = 'board-tooltip pointer-events-none absolute z-10 flex flex-col items-start gap-0.5 rounded-md bg-ink px-3 py-2 text-left text-[13px] leading-5 text-white/70 [overflow-wrap:anywhere]'

/**
 * The 100-dot board. Ranks run left to right, top to bottom, so #100 is the
 * last dot. Each guess fills its dot in a warm colour: pale for the famous
 * picks, red once you are on the dot. Misses are not on the board.
 */
export function Board({ guesses, category, activeIndex, onActiveChange, toast, foundByRank = null, constellation = false }: BoardProps) {
  const [activeRank, setActiveRank] = useState<number | null>(null)
  const byRank = new Map<number, number>()
  guesses.forEach((g, i) => {
    const rank = hitRank(g)
    if (rank !== null) byRank.set(rank, i)
  })
  const dotted = byRank.has(100)
  const dimOthers = activeIndex !== null

  return (
    <div
      className="relative w-full select-none"
      onPointerLeave={() => {
        onActiveChange(null)
        setActiveRank(null)
      }}
      role="group"
      aria-label="The top 100 board. #100, the dot, is the last one."
    >
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[1.75rem_minmax(0,1fr)]">
        <div className="grid grid-rows-10">
          {ROW_STARTS.map(start => (
            <span
              key={start}
              aria-hidden
              className="flex items-center justify-end font-tech-mono text-[11px] text-mute tabular"
            >
              {start}
            </span>
          ))}
        </div>

        <div className="relative grid grid-cols-10 [container-type:inline-size]">
          {constellation && <ConstellationLines ranks={guesses.map(hitRank)} draw />}
          {RANKS.map(rank => {
            const guessIndex = byRank.get(rank)
            const row = Math.floor((rank - 1) / 10)
            const col = (rank - 1) % 10
            return (
              <div
                key={rank}
                className={`relative flex aspect-square items-center justify-center ${dotted && row === 9 ? 'row-hop' : ''}`}
                data-tooltip-below={row < 2 || undefined}
                style={{ ['--board-col' as string]: col, animationDelay: dotted && row === 9 ? `${350 + col * 70}ms` : undefined }}
              >
                {guessIndex === undefined ? (
                  foundByRank ? (
                    <CrowdDot
                      rank={rank}
                      row={row}
                      col={col}
                      found={foundByRank[rank - 1] ?? 0}
                      active={activeRank === rank}
                      dim={dimOthers}
                      onActiveChange={r => {
                        setActiveRank(r)
                        if (r !== null) onActiveChange(null)
                      }}
                    />
                  ) : (
                    <EmptyDot rank={rank} row={row} col={col} />
                  )
                ) : (
                  <GuessDot
                    guess={guesses[guessIndex]}
                    category={category}
                    index={guessIndex}
                    active={activeIndex === guessIndex}
                    dim={dimOthers && activeIndex !== guessIndex}
                    onActiveChange={i => {
                      onActiveChange(i)
                      if (i !== null) setActiveRank(null)
                    }}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      <Toasts toast={toast} category={category} />
    </div>
  )
}

function EmptyDot({ rank, row, col }: { rank: number; row: number; col: number }) {
  const delay = (row + col) * 16

  if (rank === 100) {
    return (
      <span
        aria-hidden
        className="dot-in flex h-[56%] w-[56%] items-center justify-center rounded-full border-[1.5px] border-dot"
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
        background: rank >= ON_THE_DOT ? 'color-mix(in oklab, var(--color-dot) 40%, white)' : 'var(--color-faint)',
      }}
    />
  )
}

/**
 * An empty dot on the finished board. The whole cell is the hover target (the
 * dot itself is a few pixels); raising it says how many players found this
 * rank today, never what it was.
 */
function CrowdDot({
  rank,
  row,
  col,
  found,
  active,
  dim,
  onActiveChange,
}: {
  rank: number
  row: number
  col: number
  found: number
  active: boolean
  dim: boolean
  onActiveChange: (rank: number | null) => void
}) {
  const shown = useCountUp(Math.round(found), active)
  return (
    <>
      <button
        type="button"
        aria-label={`#${rank}: ${found === 0 ? 'no one found it today' : `${formatPercent(found)} of players found it today`}`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(rank)}
        onClick={() => onActiveChange(active ? null : rank)}
        onFocus={e => e.currentTarget.matches(':focus-visible') && onActiveChange(rank)}
        onBlur={() => onActiveChange(null)}
        className="absolute inset-0 flex cursor-default items-center justify-center rounded-full outline-none transition-[opacity,scale] duration-200 ease-out focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
        style={{ opacity: dim && !active ? 0.35 : 1, scale: active ? 1.6 : 1 }}
      >
        <EmptyDot rank={rank} row={row} col={col} />
      </button>
      <span
        role="tooltip"
        data-on={active}
        className={TOOLTIP}
      >
        <strong className="font-tech-mono font-normal text-white tabular">#{rank}</strong>
        <span>
          {found === 0 ? (
            'No one found this today'
          ) : (
            <>
              <span className="tabular text-white">{found >= 1 ? `${shown}%` : formatPercent(found)}</span> of players found this
            </>
          )}
        </span>
      </span>
    </>
  )
}

interface GuessDotProps {
  guess: Guess
  category: MetricCategory
  index: number
  active: boolean
  dim: boolean
  onActiveChange: (index: number | null) => void
}

function GuessDot({ guess, category, index, active, dim, onActiveChange }: GuessDotProps) {
  const reduce = useReducedMotion()
  const rank = guess.rank!
  const onDot = isOnTheDot(rank)

  return (
    <>
      <button
        type="button"
        aria-label={`Guess ${index + 1}: ${guess.title}, rank ${rank}`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index)}
        onClick={() => onActiveChange(active ? null : index)}
        onFocus={e => e.currentTarget.matches(':focus-visible') && onActiveChange(index)}
        onBlur={() => onActiveChange(null)}
        className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
      >
        <motion.span
          aria-hidden
          className="block h-[60%] w-[60%] rounded-full"
          style={{
            background: heatColor(rank),
            boxShadow: onDot ? '0 0 0 2.5px var(--color-paper), 0 0 0 4px var(--color-dot)' : undefined,
          }}
          initial={reduce ? { opacity: 0 } : { scale: 0 }}
          animate={{ scale: active ? 1.12 : 1, opacity: dim ? 0.35 : 1 }}
          transition={{ scale: { duration: 0.4, ease: POP }, opacity: { duration: T_UI, ease: EASE } }}
        />
      </button>
      <Raise active={active} guess={guess} category={category} />
    </>
  )
}

/**
 * Message bubbles over the top of the board, like a daily word game's:
 * the verdict first, then the hit's number ("#73 · 6.8M followers"), then a
 * note if few other players found it.
 */
function Toasts({ toast, category }: { toast: BoardProps['toast']; category: MetricCategory }) {
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-1 z-20 flex flex-col items-center gap-1.5">
      <AnimatePresence>
        {toast && <ToastStack key={toast.id} guess={toast.guess} category={category} />}
      </AnimatePresence>
    </div>
  )
}

function ToastStack({ guess, category }: { guess: Guess; category: MetricCategory }) {
  const v = verdictFor(guess)
  const rank = hitRank(guess)
  const hit = rank !== null
  const showRarity = hit && isRareFind(guess.crowdPercent)

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      className="absolute top-0 flex max-w-full flex-col items-center gap-1.5"
    >
      <motion.span
        initial={{ opacity: 0, y: -6, scale: 0.92 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: POP, delay: 0.25 }}
        className="inline-flex items-baseline gap-2 whitespace-nowrap rounded-md bg-ink px-4 py-2.5 text-[15px] font-bold text-white shadow-[0_4px_14px_rgb(0_0_0/0.18)]"
      >
        {v.label}
        {hit && <span className="font-tech-mono text-sm font-normal text-white/70 tabular">+{rank}</span>}
      </motion.span>
      {hit && (
        <motion.span
          initial={{ opacity: 0, y: -6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.3, ease: POP, delay: 0.55 }}
          className="max-w-full rounded-md bg-ink px-3 py-1.5 text-center text-[13px] font-semibold text-white shadow-[0_4px_14px_rgb(0_0_0/0.18)] [overflow-wrap:anywhere]"
        >
          <span className="font-tech-mono font-normal tabular">{hitLine(rank, guess.metricValue, category)}</span>
        </motion.span>
      )}
      {showRarity && (
        <motion.span
          initial={{ opacity: 0, y: -6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.3, ease: POP, delay: 0.85 }}
          className="whitespace-nowrap rounded-md bg-ink px-3 py-1.5 text-[13px] font-semibold text-white shadow-[0_4px_14px_rgb(0_0_0/0.18)]"
        >
          {TERMS.rareDot}
        </motion.span>
      )}
    </motion.div>
  )
}

/** Tooltip above a guessed dot: the hit, its number, and the crowd's share ticking up. */
function Raise({ active, guess, category }: { active: boolean; guess: Guess; category: MetricCategory }) {
  const crowd = guess.crowdPercent
  const shown = useCountUp(Math.round(crowd ?? 0), active)
  const metric = metricText(guess.metricValue, category)

  return (
    <span
      role="tooltip"
      data-on={active}
      className={TOOLTIP}
    >
      <span className="flex w-full items-baseline gap-2">
        <strong className="flex-none font-tech-mono font-normal text-white tabular">#{guess.rank}</strong>
        <span className="min-w-0 font-semibold text-white">{guess.title}</span>
      </span>
      {metric && <span className="tabular">{metric}</span>}
      <span>
        {crowd === null ? (
          'No one else has finished yet'
        ) : (
          <>
            <span className="tabular text-white">{crowd >= 1 ? `${shown}%` : formatPercent(crowd)}</span> of players found this
          </>
        )}
      </span>
    </span>
  )
}
