import { AnimatePresence, motion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, T_UI } from '../../../lib/motion'
import { MAX_GUESSES, MAX_SCORE, tierColors, tierFor } from '../../../lib/score'
import { useTicker } from '../../../hooks/useCountUp'

interface GuessSlotsProps {
  guesses: Guess[]
  score: number
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

const POP = [0.34, 1.56, 0.64, 1] as const

/**
 * Four tiles, one per guess. Before you play, each empty tile holds one line
 * of the rules; every guess replaces a rule with your pick, filled in its
 * tier's colour, so the rules leave exactly when you no longer need them.
 */
const RULES = ['aim for #100', 'it lands at its rank', 'the ranks add up', '#90+ is on the dot']

export function GuessSlots({ guesses, score, activeIndex, onActiveChange }: GuessSlotsProps) {
  const dimOthers = activeIndex !== null
  const shown = useTicker(score)
  const last = guesses[guesses.length - 1]
  const gained = last?.isInTop100 && last.rank ? last.rank : 0

  return (
    <div className="w-full" onPointerLeave={() => onActiveChange(null)}>
      <ol className="grid grid-cols-2 gap-2 sm:gap-2.5">
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const guess = guesses[i]
          const isNext = i === guesses.length
          return guess ? (
            <FilledTile
              key={`g${i}`}
              guess={guess}
              dim={dimOthers && activeIndex !== i}
              onEnter={() => onActiveChange(i)}
            />
          ) : (
            <li
              key={`r${i}`}
              className={`flex h-11 items-center gap-2 rounded-xl border-2 border-dashed px-3 sm:h-12 ${
                isNext ? 'border-ink/60' : 'border-line-on'
              }`}
            >
              <span className={`font-tech-mono text-xs tabular ${isNext ? 'text-ink' : 'text-mute'}`}>{i + 1}</span>
              <span className="truncate text-sm text-mute sm:text-[15px]">
                <RuleText text={RULES[i]} />
              </span>
            </li>
          )
        })}
      </ol>

      <div className="flex items-baseline justify-between px-1 pt-3">
        <span className="text-sm text-mute sm:text-base">score</span>
        <span className="relative font-tech-mono text-lg tabular sm:text-xl">
          <AnimatePresence>
            {gained > 0 && (
              <motion.span
                key={guesses.length}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: [0, 1, 1, 0], y: [6, 0, -4, -14] }}
                transition={{ duration: 1.4, times: [0, 0.2, 0.7, 1], delay: 0.35 }}
                className="pointer-events-none absolute right-[calc(100%+0.75rem)] top-0.5 text-sm text-ink"
              >
                +{gained}
              </motion.span>
            )}
          </AnimatePresence>
          {shown}
          <span className="text-mute"> / {MAX_SCORE}</span>
        </span>
      </div>
    </div>
  )
}

function FilledTile({ guess, dim, onEnter }: { guess: Guess; dim: boolean; onEnter: () => void }) {
  const tier = tierFor(guess)
  const { fill, mark } = tierColors(guess)
  const hit = tier !== 'off'
  const bullseye = tier === 'bullseye'

  return (
    <motion.li
      onPointerEnter={e => e.pointerType === 'mouse' && onEnter()}
      initial={{ scale: 0.85, opacity: 0 }}
      animate={{ scale: 1, opacity: dim ? 0.45 : 1 }}
      transition={{ scale: { duration: 0.4, ease: POP }, opacity: { duration: T_UI, ease: EASE } }}
      className={`inked-sm flex h-11 items-center gap-2 rounded-xl px-3 sm:h-12 ${bullseye ? 'text-white' : 'text-ink'}`}
      style={{ background: hit ? fill : 'var(--color-card)' }}
    >
      {hit ? (
        <span
          className="block h-3 w-3 flex-none rounded-full border-2 border-ink"
          style={{ background: bullseye ? 'var(--color-card)' : mark }}
        />
      ) : (
        <span className="relative block h-3 w-3 flex-none rounded-full border-2 border-ink">
          <span className="absolute left-1/2 top-1/2 h-[2px] w-[120%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
        </span>
      )}
      <span className={`min-w-0 flex-1 truncate text-sm font-medium sm:text-[15px] ${hit ? '' : 'text-mute line-through decoration-1'}`}>
        {hit ? guess.originalTitle : guess.item}
      </span>
      <span className="font-tech-mono text-base tabular sm:text-lg">{hit ? `#${guess.rank}` : 'off'}</span>
    </motion.li>
  )
}

/** Rank references inside a rule are set in the number face. */
function RuleText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(#\d+)/).map((part, i) =>
        /^#\d+$/.test(part) ? (
          <span key={i} className="font-tech-mono">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </>
  )
}
