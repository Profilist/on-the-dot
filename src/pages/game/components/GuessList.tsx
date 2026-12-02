import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { CategoryInfo, GuessResult } from '../../../../supabase/functions/_shared/contracts.ts'
import { EASE, T_UI } from '../../../lib/motion'
import { closestFirst, heatColor, hitRank, isOnTheDot, MAX_GUESSES, MAX_SCORE } from '../../../lib/score'
import { formatMetric } from '../../../lib/metric'
import { useTicker } from '../../../hooks/useCountUp'
import { RISK_LINE } from '../../../lib/terms'

interface GuessListProps {
  guesses: GuessResult[]
  category: Pick<CategoryInfo, 'metricFormat'>
  score: number
  activeIndex: number | null
  onActiveChange: (index: number | null) => void
}

/**
 * Your guesses, closest to #100 first, the way a hot/cold game lists them.
 * Misses sit at the bottom. The header keeps count and score.
 */
export function GuessList({ guesses, category, score, activeIndex, onActiveChange }: GuessListProps) {
  const shown = useTicker(score)
  const dimOthers = activeIndex !== null
  const order = closestFirst(guesses)

  return (
    <div className="w-full" onPointerLeave={() => onActiveChange(null)}>
      <ScoreBoard guesses={guesses} score={shown} />

      {guesses.length === 0 ? (
        <p className="py-4 text-center text-[15px] text-mute">{RISK_LINE}</p>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
            {order.map(({ g, i }) => {
              const rank = hitRank(g)
              const hit = rank !== null
              const metric = hit ? formatMetric(g.metricValue, category.metricFormat) : null
              return (
                <motion.li
                  key={i}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: dimOthers && activeIndex !== i ? 0.4 : 1, y: 0 }}
                  transition={{ layout: { duration: 0.35, ease: EASE }, opacity: { duration: T_UI }, y: { duration: 0.3, ease: EASE } }}
                  onPointerEnter={e => hit && e.pointerType === 'mouse' && onActiveChange(i)}
                  className="flex h-10 items-center gap-3 border-b border-line sm:h-11"
                >
                  {hit ? (
                    <span
                      className="block h-3.5 w-3.5 flex-none rounded-full"
                      style={{
                        background: heatColor(rank),
                        boxShadow: isOnTheDot(rank) ? '0 0 0 1.5px var(--color-paper), 0 0 0 2.5px var(--color-dot)' : undefined,
                      }}
                    />
                  ) : (
                    <span className="flex h-3.5 w-3.5 flex-none items-center justify-center text-sm font-bold leading-none text-mute">✕</span>
                  )}
                  <span className={`min-w-0 flex-1 truncate text-[15px] sm:text-base ${hit ? 'font-medium text-ink' : 'text-mute'}`}>
                    {hit ? g.title : <MissText guess={g} />}
                  </span>
                  {metric && <span className="font-tech-mono text-[13px] text-mute tabular sm:text-sm">{metric}</span>}
                  <span className={`font-tech-mono text-base tabular sm:text-lg ${hit ? 'text-ink' : 'text-mute'}`}>
                    {hit ? `#${rank}` : '—'}
                  </span>
                </motion.li>
              )
            })}
          </AnimatePresence>
        </ul>
      )}
    </div>
  )
}

/** A row that scored nothing: what was typed, or why it scored nothing. */
function MissText({ guess }: { guess: GuessResult }) {
  if (guess.outcome === 'timeout') return <>Time's up</>
  if (guess.outcome === 'duplicate') {
    return (
      <>
        {guess.title ?? guess.text} <span className="text-[13px]">· already on the board</span>
      </>
    )
  }
  return <>{guess.text}</>
}

/**
 * The game's live stats, set like a scoreboard rather than a caption: the
 * guesses as pips that fill in each guess's colour, the best rank so far, and
 * the running score in large numerals.
 */
function ScoreBoard({ guesses, score }: { guesses: GuessResult[]; score: number }) {
  const best = guesses.reduce<number | null>((b, g) => {
    const r = hitRank(g)
    return r !== null && (b === null || r > b) ? r : b
  }, null)
  const used = guesses.length

  return (
    <div className="grid grid-cols-3 items-end border-b border-line pb-3">
      <Stat label="Guesses">
        <span className="flex h-[26px] items-center gap-1.5" role="img" aria-label={`${used} of ${MAX_GUESSES} guesses used`}>
          {Array.from({ length: MAX_GUESSES }, (_, i) => (
            <Pip key={i} guess={guesses[i]} next={i === used} />
          ))}
        </span>
      </Stat>
      <Stat label="Best" align="center">
        {best === null ? (
          <span className="text-faint">—</span>
        ) : (
          <span style={{ color: isOnTheDot(best) ? 'var(--color-dot)' : 'var(--color-ink)' }}>#{best}</span>
        )}
      </Stat>
      <Stat label="Score" align="right">
        {score}
        <span className="text-[15px] text-mute">/{MAX_SCORE}</span>
      </Stat>
    </div>
  )
}

function Stat({ label, align = 'left', children }: { label: string; align?: 'left' | 'center' | 'right'; children: ReactNode }) {
  const place = align === 'center' ? 'items-center' : align === 'right' ? 'items-end' : 'items-start'
  return (
    <div className={`flex flex-col gap-1 ${place}`}>
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-mute">{label}</span>
      <span className="font-tech-mono text-[26px] leading-none text-ink tabular">{children}</span>
    </div>
  )
}

/** One guess: its heat colour if it hit, a grey ✕ if not, a ring for the one you're on, a faint ring after. */
function Pip({ guess, next }: { guess: GuessResult | undefined; next: boolean }) {
  if (!guess) {
    return (
      <span
        className="block h-3.5 w-3.5 rounded-full border-[1.5px]"
        style={{ borderColor: next ? 'var(--color-ink)' : 'var(--color-faint)' }}
      />
    )
  }
  const rank = hitRank(guess)
  if (rank === null) {
    return (
      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-soft text-[9px] font-bold leading-none text-mute">
        ✕
      </span>
    )
  }
  return (
    <span
      className="block h-3.5 w-3.5 rounded-full"
      style={{
        background: heatColor(rank),
        boxShadow: isOnTheDot(rank) ? '0 0 0 1.5px var(--color-paper), 0 0 0 2.5px var(--color-dot)' : undefined,
      }}
    />
  )
}
