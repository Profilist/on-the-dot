import { motion, AnimatePresence } from 'framer-motion'
import type { Guess } from '../../../types/game'
import { EASE, T_IN, T_UI } from '../../../lib/motion'
import { heatColor, isOnTheDot, MAX_SCORE } from '../../../lib/score'

interface GuessHistoryProps {
  guesses: Guess[]
  score: number
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

/**
 * The guesses as label/value rows. Hovering a row raises its dot on the board,
 * and the other rows step back.
 */
export function GuessHistory({ guesses, score, activeIndex, onActiveChange }: GuessHistoryProps) {
  const dimOthers = activeIndex !== null

  return (
    <div className="w-full" onPointerLeave={() => onActiveChange(null)}>
      <ul className="flex flex-col">
        <AnimatePresence initial={false}>
          {guesses.map((guess, i) => {
            const hit = guess.isInTop100 && guess.rank
            return (
              <motion.li
                key={i}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: dimOthers && activeIndex !== i ? 0.4 : 1, y: 0 }}
                transition={{ opacity: { duration: T_UI, ease: EASE }, y: { duration: T_IN, ease: EASE } }}
                onPointerEnter={e => e.pointerType === 'mouse' && onActiveChange(i)}
                className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-2 border-b border-line py-3 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto] sm:gap-x-3"
              >
                <span className="flex justify-end">
                  {hit ? (
                    <span
                      className="block h-2.5 w-2.5 rounded-full"
                      style={{ background: heatColor(guess.rank!) }}
                    />
                  ) : (
                    <span className="relative block h-2.5 w-2.5 rounded-full border border-ink">
                      <span className="absolute left-1/2 top-1/2 h-px w-[140%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink" />
                    </span>
                  )}
                </span>
                <span className="min-w-0 truncate text-base sm:text-lg">
                  {hit ? guess.originalTitle : <span className="text-mute">{guess.item}</span>}
                </span>
                <span
                  className={`font-tech-mono text-lg tabular sm:text-xl ${
                    hit && isOnTheDot(guess.rank) ? 'text-dot' : hit ? 'text-ink' : 'text-mute'
                  }`}
                >
                  {hit ? `#${guess.rank}` : 'off'}
                </span>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>

      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-baseline gap-x-2 pt-3 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto] sm:gap-x-3">
        <span />
        <span className="text-mute">score</span>
        <span className="font-tech-mono text-lg tabular sm:text-xl">
          <motion.span
            key={score}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE }}
            className="inline-block"
          >
            {score}
          </motion.span>
          <span className="text-mute"> / {MAX_SCORE}</span>
        </span>
      </div>
    </div>
  )
}
