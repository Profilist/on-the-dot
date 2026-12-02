import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { MAX_GUESSES, MAX_SCORE } from '../../../lib/score'
import { useTicker } from '../../../hooks/useCountUp'

interface StatsRowProps {
  score: number
  guessesLeft: number
}

const POP = [0.34, 1.56, 0.64, 1] as const

/**
 * Target, score and guesses left: three big numbers under small labels,
 * split by hairlines, like the stat line on a puzzle page. No boxes.
 */
export function StatsRow({ score, guessesLeft }: StatsRowProps) {
  const shown = useTicker(score, 650, 0)

  return (
    <dl className="grid grid-cols-3 divide-x divide-line border-y border-line">
      <Stat label="Target">
        <span className="inline-flex items-center gap-2">
          <span className="relative flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-dot sm:h-4 sm:w-4">
            <span className="h-1 w-1 rounded-full bg-dot" />
          </span>
          <span className="text-dot">#100</span>
        </span>
      </Stat>

      <Stat label="Score">
        <motion.span
          key={score}
          initial={{ scale: score > 0 ? 1.18 : 1 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.45, ease: POP }}
          className="inline-block origin-left"
        >
          {shown}
        </motion.span>
        <span className="ml-0.5 text-sm text-mute sm:text-base">/{MAX_SCORE}</span>
      </Stat>

      <Stat label="Guesses left">
        <span className="inline-flex items-center gap-2.5">
          {guessesLeft}
          <span className="inline-flex gap-1" aria-hidden>
            {Array.from({ length: MAX_GUESSES }, (_, i) => (
              <motion.span
                key={i}
                animate={{ scale: i < guessesLeft ? 1 : 0.7, backgroundColor: i < guessesLeft ? 'var(--color-ink)' : 'var(--color-line)' }}
                transition={{ duration: 0.3, ease: POP }}
                className="block h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5"
              />
            ))}
          </span>
        </span>
      </Stat>
    </dl>
  )
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-3 py-2.5 first:pl-0 sm:px-4 sm:py-3 [@media(max-height:720px)]:py-2">
      <dt className="truncate text-[11px] font-bold uppercase tracking-[0.08em] text-mute">{label}</dt>
      <dd className="font-tech-mono text-[26px] leading-none tabular text-ink sm:text-[30px]">{children}</dd>
    </div>
  )
}
