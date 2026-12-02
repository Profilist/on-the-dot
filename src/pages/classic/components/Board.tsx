import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, T_UI } from '../../../lib/motion'
import { heatColor, isOnTheDot, ON_THE_DOT, rarityFor, verdictFor } from '../../../lib/classicScore'
import { useCountUp } from '../../../hooks/useCountUp'

interface BoardProps {
  guesses: Guess[]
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
export function Board({ guesses, activeIndex, onActiveChange, toast }: BoardProps) {
  const byRank = new Map<number, number>()
  guesses.forEach((g, i) => {
    if (g.isInTop100 && g.rank) byRank.set(g.rank, i)
  })
  const bullseye = byRank.has(100)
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
                className={`relative flex aspect-square items-center justify-center ${bullseye && row === 9 ? 'row-hop' : ''}`}
                style={{ animationDelay: bullseye && row === 9 ? `${350 + col * 70}ms` : undefined }}
              >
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

      <Toasts toast={toast} />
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
  const onDot = isOnTheDot(rank)

  return (
    <>
      <motion.button
        type="button"
        aria-label={`Guess ${index + 1}: ${guess.originalTitle}, rank ${rank}`}
        onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(index)}
        onClick={() => onActiveChange(active ? null : index)}
        onFocus={() => onActiveChange(index)}
        onBlur={() => onActiveChange(null)}
        className="relative h-[60%] w-[60%] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
        style={{
          background: heatColor(rank),
          boxShadow: onDot ? '0 0 0 2.5px var(--color-paper), 0 0 0 4px var(--color-dot)' : undefined,
        }}
        initial={reduce ? { opacity: 0 } : { scale: 0 }}
        animate={{ scale: active ? 1.12 : 1, opacity: dim ? 0.35 : 1 }}
        transition={{ scale: { duration: 0.4, ease: POP }, opacity: { duration: T_UI, ease: EASE } }}
      />
      <Raise active={active} col={col} guess={guess} />
    </>
  )
}

/**
 * Message bubbles over the top of the board, like a daily word game's:
 * the verdict first, then a second one if the pick was a rare find.
 */
function Toasts({ toast }: { toast: BoardProps['toast'] }) {
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-1 z-20 flex flex-col items-center gap-1.5">
      <AnimatePresence>
        {toast && <ToastStack key={toast.id} guess={toast.guess} />}
      </AnimatePresence>
    </div>
  )
}

function ToastStack({ guess }: { guess: Guess }) {
  const v = verdictFor(guess)
  const rarity = rarityFor(guess.guessCount)
  const hit = guess.isInTop100 && guess.rank
  const showRarity = hit && rarity.level >= 2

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
        {hit && <span className="font-tech-mono text-sm font-normal text-white/70 tabular">+{guess.rank}</span>}
      </motion.span>
      {showRarity && (
        <motion.span
          initial={{ opacity: 0, y: -6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.3, ease: POP, delay: 0.55 }}
          className="whitespace-nowrap rounded-md bg-ink px-3 py-1.5 text-[13px] font-semibold text-white shadow-[0_4px_14px_rgb(0_0_0/0.18)]"
        >
          {rarity.label}
        </motion.span>
      )}
    </motion.div>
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
      className="raise pointer-events-none absolute bottom-[calc(100%+2px)] left-1/2 z-10 flex max-w-[15rem] flex-col items-start gap-0.5 rounded-md bg-ink px-3 py-2 text-left text-[13px] leading-5 text-white/70"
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
