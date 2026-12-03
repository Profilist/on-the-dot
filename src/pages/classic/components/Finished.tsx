import { useCallback, useRef, useState } from 'react'
import type { Guess } from '../../../types/game'
import { heatColor, isOnTheDot, MAX_SCORE, rarityFor } from '../../../lib/classicScore'
import { challengeNumber, longDate, shortDate } from '../../../lib/daily'
import { LABEL, RESULT_ACTION, ROW, STRIP } from '../../../lib/resultsStyle'
import { playCopied } from '../../../lib/sfx'
import { Board } from './Board'

interface FinishedProps {
  score: number
  streak: number
  maxStreak: number
  /** Today's category, sentence cased: the page's headline. */
  category: string
  guesses: Guess[]
  onPlayAgain: () => void
  onShare: () => void
  onClose: () => void
  categoryStats: {
    totalPlays: number
    totalScore: number
    scoreDistribution: number[]
  }
}

/**
 * Unlimited's results, set on the same newspaper page as the daily game's
 * (src/pages/game/components/Finished.tsx): the strip and its heavy rule, the
 * headline, the board beside the score, then a ruled row per section. The two
 * share their frame from lib/resultsStyle, so neither drifts from the other.
 */
export function Finished({
  score,
  streak,
  maxStreak,
  category,
  guesses,
  onPlayAgain,
  onShare,
  onClose,
  categoryStats,
}: FinishedProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const averageScore = categoryStats.totalPlays > 0
    ? Math.round(categoryStats.totalScore / categoryStats.totalPlays)
    : 0

  const calculatePercentile = (score: number, distribution: number[]) => {
    if (distribution.length === 0) return 0
    const belowScore = distribution.filter(s => s < score).length
    return Math.round((belowScore / distribution.length) * 100)
  }

  const getMessage = (score: number) => {
    if (score <= 24) return "Wrong category?"
    if (score <= 49) return "Interesting score"
    if (score <= 99) return "Need a teammate?"
    if (score <= 149) return "Insightful"
    if (score <= 199) return "Congrats!"
    if (score <= 249) return "Kudos to you!"
    if (score <= 299) return "Love this!"
    if (score <= 384) return "LUCK OR GENIUS?"
    return "GOAT"
  }

  const today = new Date()
  const word = getMessage(score)
  // Closest to #100 first, the way the daily page lists them; misses last.
  const closestFirst = guesses
    .map((g, i) => ({ g, i }))
    .sort((a, b) => (b.g.isInTop100 ? b.g.rank ?? 0 : -1) - (a.g.isInTop100 ? a.g.rank ?? 0 : -1))

  return (
    <article className="w-full border-b-[3px] border-ink">
      <div className={STRIP}>
        <span>Results</span>
        <span className="font-semibold text-mute">On the Dot · Unlimited</span>
      </div>

      <header className="pb-3 pt-3 [overflow-wrap:anywhere] sm:pb-4 sm:pt-4">
        <p className="flex items-center text-[13px]">
          <span aria-hidden className="mr-1.5 h-2.5 w-2.5 flex-none rounded-full bg-dot" />
          <span className="font-bold tabular">No. {challengeNumber(today)}</span>
          <span className="text-mute">
            <span className="mx-1">·</span>
            <span className="hidden sm:inline">{longDate(today)}</span>
            <span className="sm:hidden">{shortDate(today)}</span>
          </span>
        </p>
        <h1
          className={`mt-1.5 font-extrabold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] ${
            category.length > 22 ? 'text-[1.75rem] sm:text-[2rem]' : 'text-[2rem] sm:text-[2.5rem]'
          }`}
        >
          {category}
        </h1>
      </header>

      <section
        aria-label="Your board"
        className="grid items-center gap-3 pb-3 sm:grid-cols-[minmax(0,min(56%,25rem))_minmax(0,1fr)] sm:gap-6 sm:pb-5 lg:gap-10"
      >
        <div className="w-full max-w-[25rem] bg-[#f4f3ef] p-2.5 sm:p-3">
          <Board guesses={guesses} activeIndex={activeIndex} onActiveChange={setActiveIndex} toast={null} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 sm:block">
            <p className="flex items-baseline gap-2 font-tech-mono leading-none tabular" aria-hidden>
              <span className="text-[2.5rem] tracking-[-0.055em] sm:text-[clamp(3.5rem,7vw,5rem)]">{score}</span>
              <span className="text-base text-mute sm:text-xl">/ {MAX_SCORE}</span>
            </p>
            <p className="sr-only">{score} of {MAX_SCORE}</p>
            <p className="flex flex-wrap items-baseline gap-x-2 sm:mt-2">
              <span className="text-sm font-semibold sm:text-lg">{word}</span>
            </p>
          </div>
          <Placing
            percentile={calculatePercentile(score, categoryStats.scoreDistribution)}
            plays={categoryStats.totalPlays}
          />
          <div className="mt-1 flex flex-wrap gap-x-4 sm:mt-2">
            <ShareButton onShare={onShare} />
            <button type="button" className={RESULT_ACTION} onClick={onPlayAgain}>Play again</button>
            <button type="button" className={RESULT_ACTION} onClick={onClose}>Back to the board</button>
          </div>
        </div>
      </section>

      <section aria-labelledby="your-guesses" className={ROW}>
        <h2 id="your-guesses" className={LABEL}>Your guesses</h2>
        <div className="min-w-0">
          <table aria-labelledby="your-guesses" className="w-full table-fixed text-sm">
            <thead className="font-tech-mono text-mute">
              <tr className="border-b border-line">
                <th scope="col" className="pb-2 text-left font-normal"><span className="sr-only">Guess</span></th>
                <th scope="col" className="w-12 pb-2 text-right font-normal sm:w-16">Rank</th>
                <th scope="col" className="w-20 pb-2 text-right font-normal sm:w-24">Picked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {closestFirst.map(({ g, i }) => (
                <YourGuessRow key={i} guess={g} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="streak" className={ROW}>
        <h2 id="streak" className={LABEL}>Streak</h2>
        <div className="min-w-0 text-sm">
          <p>
            <span className="font-tech-mono tabular">{streak}</span> {streak === 1 ? 'day' : 'days'} in a row
          </p>
          <p className="mt-1 text-mute">
            Longest <span className="font-tech-mono tabular">{maxStreak}</span> {maxStreak === 1 ? 'day' : 'days'}
          </p>
        </div>
      </section>

      <footer className={ROW}>
        <div className="min-w-0 text-xs leading-5 text-mute sm:col-start-2">
          {categoryStats.totalPlays > 0 ? (
            <p>
              This category averages <span className="font-tech-mono tabular">{averageScore}</span> of{' '}
              <span className="tabular">{MAX_SCORE}</span> over{' '}
              <span className="tabular">{categoryStats.totalPlays.toLocaleString()}</span>{' '}
              {categoryStats.totalPlays === 1 ? 'play' : 'plays'}.
            </p>
          ) : (
            <p>Nobody has played this category before.</p>
          )}
          <p>Unlimited games don't count toward the daily puzzle.</p>
        </div>
      </footer>
    </article>
  )
}

/** Where this game placed among every play of the category, in one line. */
function Placing({ percentile, plays }: { percentile: number; plays: number }) {
  return (
    <p className="mt-1.5 text-sm leading-5 text-mute">
      {plays <= 1 ? (
        'The first play in this category.'
      ) : (
        <>
          At or above <span className="font-semibold text-ink tabular">{percentile}%</span> of{' '}
          <span className="tabular">{plays.toLocaleString()}</span> plays
        </>
      )}
    </p>
  )
}

function HitDot({ rank }: { rank: number }) {
  return (
    <span
      aria-hidden
      className="block size-2.5 flex-none rounded-full"
      style={{
        background: heatColor(rank),
        boxShadow: isOnTheDot(rank) ? '0 0 0 1px var(--color-paper), 0 0 0 2px var(--color-dot)' : undefined,
      }}
    />
  )
}

function YourGuessRow({ guess }: { guess: Guess }) {
  const hit = guess.isInTop100 && guess.rank ? guess.rank : null
  return (
    <tr>
      <th scope="row" className={`py-2 pr-2 text-left font-normal ${hit === null ? 'text-mute' : 'text-ink'}`}>
        <span className="flex items-baseline gap-2.5">
          <span className="inline-flex w-3 flex-none items-center justify-center self-start pt-1.5" aria-hidden>
            {hit !== null ? <HitDot rank={hit} /> : <span className="text-xs leading-none">×</span>}
          </span>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {hit !== null ? guess.originalTitle : guess.item}
            {hit !== null && (
              <span className="ml-2 inline-block font-tech-mono text-xs text-mute tabular">
                {rarityFor(guess.guessCount).label}
              </span>
            )}
          </span>
        </span>
      </th>
      <td className={`text-right font-tech-mono tabular ${hit === null ? 'text-mute' : 'text-ink'}`}>
        {hit !== null ? `#${hit}` : '—'}
      </td>
      <td className="text-right font-tech-mono text-mute tabular">
        {hit !== null ? guess.guessCount.toLocaleString() : '—'}
      </td>
    </tr>
  )
}

/** Share, with the same "Copied" beat the daily page has. */
function ShareButton({ onShare }: { onShare: () => void }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef(0)

  const share = useCallback(() => {
    clearTimeout(timer.current)
    onShare()
    setCopied(true)
    playCopied()
    timer.current = window.setTimeout(() => setCopied(false), 2000)
  }, [onShare])

  return (
    <button type="button" onClick={share} className={RESULT_ACTION}>
      <span aria-live="polite" className="whitespace-nowrap">{copied ? 'Copied' : 'Share your results'}</span>
    </button>
  )
}
