import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { CategoryInfo, GuessResult } from '../../../../supabase/functions/_shared/contracts.ts'
import { EASE, T_UI } from '../../../lib/motion'
import { heatColor, hitRank, isOnTheDot, isRareFind, verdictFor } from '../../../lib/score'
import { formatPercent, hitLine, metricText } from '../../../lib/metric'
import { useCountUp } from '../../../hooks/useCountUp'
import { TERMS } from '../../../lib/terms'

type Guess = GuessResult
type MetricCategory = Pick<CategoryInfo, 'metricLabel' | 'metricFormat'>

interface BoardProps {
  guesses: Guess[]
  /** How the list's numbers are written ("6.8M followers"). */
  category: MetricCategory
  /** The guess whose dot is raised (hovered, focused or tapped). */
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
  /** The guess to call out in a toast, and an id that changes per guess. */
  toast: { id: number; guess: Guess } | null
}

const RANKS = Array.from({ length: 100 }, (_, i) => i + 1)
const ROW_STARTS = Array.from({ length: 10 }, (_, i) => i * 10 + 1)
const POP = [0.34, 1.56, 0.64, 1] as const

/**
 * The 100-dot board. Ranks run left to right, top to bottom, so #100 is the
 * last dot. Each guess fills its dot in a warm colour: pale for the famous
 * picks, red once you are on the dot. Misses are not on the board.
 */
export function Board({ guesses, category, activeIndex, onActiveChange, toast }: BoardProps) {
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
      onPointerLeave={() => onActiveChange(null)}
      role="group"
      aria-label="The top 100 board. #100, the dot, is the last one."
    >
      {/* A clearing of plain paper, so the page's dot grid never reads as part of the board. */}
      <div aria-hidden className="absolute -inset-3 rounded-[1.25rem] bg-paper" />
      <div className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[1.75rem_minmax(0,1fr)]">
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

        <div className="grid grid-cols-10">
          {RANKS.map(rank => {
            const guessIndex = byRank.get(rank)
            const row = Math.floor((rank - 1) / 10)
            const col = (rank - 1) % 10
            return (
              <div
                key={rank}
                className={`relative flex aspect-square items-center justify-center ${dotted && row === 9 ? 'row-hop' : ''}`}
                style={{ animationDelay: dotted && row === 9 ? `${350 + col * 70}ms` : undefined }}
              >
                {guessIndex === undefined ? (
                  <EmptyDot rank={rank} row={row} col={col} live={!dotted} />
                ) : (
                  <GuessDot
                    guess={guesses[guessIndex]}
                    category={category}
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

      <Toasts toast={toast} category={category} />
    </div>
  )
}

/**
 * An empty slot. The empty board is a preview of the heat scale: each dot is a
 * faint version of the colour a hit there would get, and grows a little toward
 * #100, so the board itself says "aim for the red corner" before any guess.
 * #100 is the target ring, pulsing gently until someone hits it.
 */
function EmptyDot({ rank, row, col, live }: { rank: number; row: number; col: number; live: boolean }) {
  const delay = (row + col) * 16

  if (rank === 100) {
    return (
      <span
        aria-hidden
        className={`dot-in flex h-[64%] w-[64%] items-center justify-center rounded-full border-2 border-dot ${live ? 'target-pulse' : ''}`}
        style={{ animationDelay: `${delay + 120}ms` }}
      >
        <span className="h-[32%] w-[32%] rounded-full bg-dot" />
      </span>
    )
  }

  const t = rank / 100
  const size = `${Math.round(22 + 8 * t)}%`
  return (
    <span
      aria-hidden
      className="dot-in block min-h-[5px] min-w-[5px] rounded-full"
      style={{
        width: size,
        height: size,
        animationDelay: `${delay}ms`,
        background: `color-mix(in oklab, ${heatColor(rank)} ${Math.round(6 + 30 * t)}%, var(--color-slot))`,
      }}
    />
  )
}

interface GuessDotProps {
  guess: Guess
  category: MetricCategory
  index: number
  col: number
  active: boolean
  dim: boolean
  onActiveChange: (index: number | null) => void
}

function GuessDot({ guess, category, index, col, active, dim, onActiveChange }: GuessDotProps) {
  const reduce = useReducedMotion()
  const rank = guess.rank!
  const onDot = isOnTheDot(rank)

  return (
    <>
      <motion.button
        type="button"
        aria-label={`Guess ${index + 1}: ${guess.title}, rank ${rank}`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index)}
        onClick={() => onActiveChange(active ? null : index)}
        onFocus={() => onActiveChange(index)}
        onBlur={() => onActiveChange(null)}
        className="relative h-[70%] w-[70%] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
        style={{
          background: heatColor(rank),
          boxShadow: onDot ? '0 0 0 2.5px var(--color-paper), 0 0 0 4px var(--color-dot)' : undefined,
        }}
        initial={reduce ? { opacity: 0 } : { scale: 0 }}
        animate={{ scale: active ? 1.12 : 1, opacity: dim ? 0.35 : 1 }}
        transition={{ scale: { duration: 0.4, ease: POP }, opacity: { duration: T_UI, ease: EASE } }}
      />
      <Raise active={active} col={col} guess={guess} category={category} />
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
      className="absolute top-0 flex flex-col items-center gap-1.5"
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
          className="whitespace-nowrap rounded-md bg-ink px-3 py-1.5 text-[13px] font-semibold text-white shadow-[0_4px_14px_rgb(0_0_0/0.18)]"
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
function Raise({ active, col, guess, category }: { active: boolean; col: number; guess: Guess; category: MetricCategory }) {
  const crowd = guess.crowdPercent
  const shown = useCountUp(Math.round(crowd ?? 0), active)
  const dx = col <= 1 ? 72 - col * 28 : col >= 8 ? -72 + (9 - col) * 28 : 0
  const metric = metricText(guess.metricValue, category)

  return (
    <span
      role="tooltip"
      data-on={active}
      className="raise pointer-events-none absolute bottom-[calc(100%+2px)] left-1/2 z-10 flex max-w-[15rem] flex-col items-start gap-0.5 rounded-md bg-ink px-3 py-2 text-left text-[13px] leading-5 text-white/70"
      style={{ ['--dx' as string]: `${dx}px` }}
    >
      <span className="flex w-full items-baseline gap-2 whitespace-nowrap">
        <strong className="font-tech-mono font-normal text-white tabular">#{guess.rank}</strong>
        <span className="truncate font-semibold text-white">{guess.title}</span>
      </span>
      {metric && <span className="whitespace-nowrap tabular">{metric}</span>}
      <span className="whitespace-nowrap">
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
