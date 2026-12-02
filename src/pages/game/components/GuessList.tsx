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
/**
 * One pip per turn: a dot in the hit's colour, a small ✕ for a miss, an empty
 * ring for a turn still to come. Decorative; the count beside it carries the words.
 */
function Pips({ guesses }: { guesses: GuessResult[] }) {
  return (
    <span aria-hidden className="inline-flex items-center gap-1 self-center">
      {Array.from({ length: MAX_GUESSES }, (_, i) => {
        const g = guesses[i]
        const rank = g ? hitRank(g) : null
        if (!g) return <span key={i} className="block h-2 w-2 rounded-full border-[1.5px] border-faint" />
        if (rank === null) return <span key={i} className="flex h-2 w-2 items-center justify-center text-[10px] font-bold leading-none text-mute">✕</span>
        return <span key={i} className="block h-2 w-2 rounded-full" style={{ background: heatColor(rank) }} />
      })}
    </span>
  )
}

export function GuessList({ guesses, category, score, activeIndex, onActiveChange }: GuessListProps) {
  const shown = useTicker(score)
  const dimOthers = activeIndex !== null
  const order = closestFirst(guesses)

  return (
    <div className="w-full" onPointerLeave={() => onActiveChange(null)}>
      <div className="flex items-baseline justify-between border-b border-line pb-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-mute">
        <span className="inline-flex items-baseline gap-2">
          <span>
            Guesses{' '}
            <span className="font-tech-mono text-[19px] font-normal normal-case tracking-normal text-ink tabular">
              {guesses.length}
              <span className="text-[14px] text-mute">/{MAX_GUESSES}</span>
            </span>
          </span>
          <Pips guesses={guesses} />
        </span>
        <span>
          Score{' '}
          <span className="font-tech-mono text-[19px] font-normal normal-case tracking-normal text-ink tabular">
            {shown}
            <span className="text-[14px] text-mute">/{MAX_SCORE}</span>
          </span>
        </span>
      </div>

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
