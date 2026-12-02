import { AnimatePresence, motion } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, T_UI } from '../../../lib/motion'
import { heatColor, MAX_GUESSES, MAX_SCORE } from '../../../lib/score'
import { useTicker } from '../../../hooks/useCountUp'

interface GuessSlotsProps {
  guesses: Guess[]
  score: number
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

/**
 * Four fixed slots, one per guess. Before you play, each empty slot holds one
 * line of the rules; every guess replaces a rule, so the rules leave exactly
 * when you no longer need them, and nothing on the page moves.
 */
const RULES = ['aim for #100', 'it lands at its rank', 'the ranks add up', '#90+ is on the dot']

export function GuessSlots({ guesses, score, activeIndex, onActiveChange }: GuessSlotsProps) {
  const dimOthers = activeIndex !== null
  const shown = useTicker(score)
  const last = guesses[guesses.length - 1]
  const gained = last?.isInTop100 && last.rank ? last.rank : 0

  return (
    <div className="w-full" onPointerLeave={() => onActiveChange(null)}>
      <ol className="grid grid-cols-2 gap-x-4 sm:gap-x-6">
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const guess = guesses[i]
          const isNext = i === guesses.length
          return (
            <motion.li
              key={i}
              animate={{ opacity: guess && dimOthers && activeIndex !== i ? 0.4 : 1 }}
              transition={{ duration: T_UI, ease: EASE }}
              onPointerEnter={e => guess && e.pointerType === 'mouse' && onActiveChange(i)}
              className="grid h-11 grid-cols-[1.1rem_minmax(0,1fr)_auto] items-center gap-x-2 border-b border-line sm:h-12 sm:grid-cols-[1.25rem_minmax(0,1fr)_auto]"
            >
              <Marker guess={guess} index={i} isNext={isNext} />
              <span className="relative h-6 min-w-0 overflow-hidden">
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={guess ? 'guess' : 'rule'}
                    initial={{ y: 14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -14, opacity: 0 }}
                    transition={{ duration: 0.45, ease: EASE }}
                    className={`absolute inset-0 truncate text-sm leading-6 sm:text-base ${
                      guess ? (guess.isInTop100 ? 'text-ink' : 'text-mute') : 'text-mute'
                    }`}
                  >
                    {guess ? (guess.isInTop100 ? guess.originalTitle : guess.item) : <RuleText text={RULES[i]} />}
                  </motion.span>
                </AnimatePresence>
              </span>
              <span
                className={`font-tech-mono text-base tabular sm:text-lg ${guess && !guess.isInTop100 ? 'text-mute' : ''}`}
                style={{ color: guess?.isInTop100 && guess.rank ? heatColor(guess.rank) : undefined }}
              >
                {guess ? (guess.isInTop100 ? `#${guess.rank}` : 'off') : null}
              </span>
            </motion.li>
          )
        })}
      </ol>

      <div className="flex items-baseline justify-between pt-3">
        <span className="text-sm text-mute sm:text-base">score</span>
        <span className="relative font-tech-mono text-lg tabular sm:text-xl">
          <AnimatePresence>
            {gained > 0 && (
              <motion.span
                key={guesses.length}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: [0, 1, 1, 0], y: [6, 0, -4, -14] }}
                transition={{ duration: 1.4, times: [0, 0.2, 0.7, 1], delay: 0.35 }}
                className="pointer-events-none absolute right-[calc(100%+0.75rem)] top-0.5 text-sm"
                style={{ color: heatColor(gained) }}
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

function Marker({ guess, index, isNext }: { guess?: Guess; index: number; isNext: boolean }) {
  if (!guess) {
    return (
      <span className={`font-tech-mono text-xs tabular transition-colors duration-150 ${isNext ? 'text-ink' : 'text-faint'}`}>
        {index + 1}
      </span>
    )
  }
  if (!guess.isInTop100 || !guess.rank) {
    return (
      <span className="relative block h-2.5 w-2.5 rounded-full border border-ink">
        <span className="absolute left-1/2 top-1/2 h-px w-[140%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
      </span>
    )
  }
  return (
    <motion.span
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="block h-2.5 w-2.5 rounded-full"
      style={{ background: heatColor(guess.rank) }}
    />
  )
}
