import { motion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { GuessResult, RevealItem, RevealResponse, SessionState } from '../../../../supabase/functions/_shared/contracts.ts'
import type { DailyApiError } from '../../../lib/dailyApi'
import { closestFirst, heatColor, hitRank, isOnTheDot, MAX_SCORE, ON_THE_DOT, scoreTitle } from '../../../lib/score'
import { TERMS } from '../../../lib/terms'
import { formatMetric, formatPercent } from '../../../lib/metric'
import { asOfLabel } from '../../../lib/clock'
import { categoryTitle, splitSteamCredit, STEAM_URL } from '../../../lib/share'
import { EASE, T_IN, stagger } from '../../../lib/motion'
import { playCopied, playResults } from '../../../lib/sfx'
import { Board } from './Board'
import { InlineError, NextPuzzleCountdown, PuzzleHeading, TargetDot } from './Daily'

interface FinishedProps {
  session: SessionState
  reveal: RevealResponse | null
  revealError: DailyApiError | null
  onRetryReveal: () => void
  offsetMs: number
  shareText: string
  /** The game ended on this visit (not a finished game reopened): play its tune. */
  celebrate?: boolean
  /** The countdown reached the next puzzle. */
  onNextPuzzle: () => void
}

const rise = (i: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: T_IN, ease: EASE, delay: stagger(i) },
})

/**
 * The day's results, locked until the next puzzle: the score and where it
 * placed, the board with your hits, the top of the list, and the credits.
 */
export function Finished({ session, reveal, revealError, onRetryReveal, offsetMs, shareText, celebrate = false, onNextPuzzle }: FinishedProps) {
  const { category, guesses, score } = session
  // Your four notes, then the day's chord, once, as the results come in.
  useEffect(() => {
    if (celebrate) playResults(guesses, score)
    // Only on arrival, not when the session object refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrate])
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  // Your hits with today's crowd share, now that the list is out.
  const crowdByTitle = new Map(reveal?.items.map(i => [i.title, i.crowdPercent]) ?? [])
  const shown: GuessResult[] = guesses.map(g =>
    g.outcome === 'hit' && g.title !== null && crowdByTitle.has(g.title) ? { ...g, crowdPercent: crowdByTitle.get(g.title)! } : g,
  )
  const hitTitles = new Set(shown.filter(g => hitRank(g) !== null).map(g => g.title))
  const top = reveal ? reveal.items.filter(i => i.rank >= ON_THE_DOT).sort((a, b) => b.rank - a.rank) : []

  return (
    <div className="flex w-full flex-col gap-6">
      <motion.header {...rise(0)}>
        <PuzzleHeading puzzle={session.puzzle} title={categoryTitle(category.displayName)} />
      </motion.header>

      <motion.section {...rise(1)} aria-label="Your score" className="text-center">
        <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-mute">Your score</p>
        <p className="mt-1 font-tech-mono text-[3.5rem] leading-none tabular">
          {score}
          <span className="text-2xl text-mute">/{MAX_SCORE}</span>
        </p>
        <p className="mt-2 text-xl font-bold">
          {scoreTitle(score, guesses)}
          {!session.hintUsed && (
            <span className="ml-2 align-middle text-[12px] font-semibold uppercase tracking-[0.08em] text-mute">No peek</span>
          )}
        </p>
        <Placing reveal={reveal} score={score} />
      </motion.section>

      <motion.div {...rise(2)} className="flex flex-col items-center gap-3">
        <ShareButton text={shareText} />
        <NextPuzzleCountdown endsAt={session.puzzle.endsAt} offsetMs={offsetMs} onElapsed={onNextPuzzle} />
      </motion.div>

      <motion.div {...rise(3)} className="mx-auto w-[min(100%,22rem)]">
        <Board
          guesses={shown}
          category={category}
          activeIndex={activeIndex}
          onActiveChange={setActiveIndex}
          toast={null}
        />
      </motion.div>

      <motion.section {...rise(4)} aria-labelledby="your-guesses">
        <SectionTitle id="your-guesses" right="Found by">
          Your guesses
        </SectionTitle>
        <ul>
          {closestFirst(shown).map(({ g, i }) => (
            <YourGuessRow key={i} guess={g} />
          ))}
        </ul>
      </motion.section>

      <motion.section {...rise(5)} aria-labelledby="top-of-list">
        <SectionTitle id="top-of-list" right="Found by">
          {TERMS.onTheDot} today
        </SectionTitle>
        {revealError ? (
          <InlineError message="Couldn't load the full list." onRetry={onRetryReveal} />
        ) : !reveal ? (
          <p className="py-4 text-center text-[15px] text-mute">Loading the list…</p>
        ) : (
          <ul>
            {top.map(item => (
              <TopRow key={`${item.rank}-${item.title}`} item={item} format={category.metricFormat} mine={hitTitles.has(item.title)} />
            ))}
          </ul>
        )}
      </motion.section>

      <motion.footer {...rise(6)} className="pb-2 text-center text-[13px] leading-5 text-mute">
        <p>Numbers as of {asOfLabel(category.asOf)}.</p>
        {category.sourceNote && <SourceCredit note={category.sourceNote} />}
      </motion.footer>
    </div>
  )
}

/** Where you placed among today's players in your variant. */
function Placing({ reveal, score }: { reveal: RevealResponse | null; score: number }) {
  if (!reveal) return <p className="mt-1 h-6 text-[15px] text-mute" aria-hidden />
  const { players, yourPercentile, scoreHistogram, hintPercent } = reveal.crowd
  return (
    <>
      <p className="mt-1 text-[15px] text-mute">
        {players <= 1 ? (
          "You're the first to finish today."
        ) : (
          <>
            At or above <span className="font-semibold text-ink tabular">{formatPercent(yourPercentile)}</span> of{' '}
            <span className="tabular">{players.toLocaleString()}</span> players today
            <span className="block text-[13px]">
              <span className="tabular">{formatPercent(hintPercent)}</span> peeked
            </span>
          </>
        )}
      </p>
      {players > 1 && <Histogram buckets={scoreHistogram} score={score} />}
    </>
  )
}

/** Today's scores in 40 flat bars, yours in the dot's red. */
function Histogram({ buckets, score }: { buckets: number[]; score: number }) {
  const max = Math.max(1, ...buckets)
  const mine = Math.min(buckets.length - 1, Math.floor(score / 10))
  return (
    <div className="mx-auto mt-4 w-[min(100%,22rem)]" aria-hidden>
      <div className="flex h-12 items-end gap-[2px]">
        {buckets.map((n, i) => (
          <span
            key={i}
            className="block flex-1 rounded-t-[1px]"
            style={{
              height: `${Math.max(n > 0 ? 6 : 2, (n / max) * 100)}%`,
              background: i === mine ? 'var(--color-dot)' : 'var(--color-faint)',
            }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between font-tech-mono text-[11px] text-mute tabular">
        <span>0</span>
        <span>{MAX_SCORE}</span>
      </div>
    </div>
  )
}

function ShareButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef(0)

  const share = useCallback(async () => {
    clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
      playCopied()
    } catch {
      // No clipboard (an old browser, an insecure origin): the system share sheet, if any.
      try {
        if (!navigator.share) throw new Error('no share')
        await navigator.share({ text })
        setState('idle')
        return
      } catch {
        setState('failed')
      }
    }
    timer.current = window.setTimeout(() => setState('idle'), 2000)
  }, [text])

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex h-12 w-full max-w-[20rem] items-center justify-center gap-2 rounded-full bg-ink text-[17px] font-semibold text-white"
    >
      <span aria-live="polite">{state === 'copied' ? 'Copied. Paste it anywhere' : state === 'failed' ? "Couldn't copy" : 'Share your Dot'}</span>
      {state === 'idle' && (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 3v12" />
          <path d="m7 8 5-5 5 5" />
          <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
        </svg>
      )}
    </button>
  )
}

function SectionTitle({ id, children, right }: { id: string; children: ReactNode; right?: string }) {
  return (
    <div className="flex items-baseline justify-between border-b border-line pb-1.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-mute">
      <h2 id={id}>{children}</h2>
      {right && <span aria-hidden>{right}</span>}
    </div>
  )
}

function HitDot({ rank }: { rank: number }) {
  return (
    <span
      className="block h-3.5 w-3.5 flex-none rounded-full"
      style={{
        background: heatColor(rank),
        boxShadow: isOnTheDot(rank) ? '0 0 0 1.5px var(--color-paper), 0 0 0 2.5px var(--color-dot)' : undefined,
      }}
    />
  )
}

function YourGuessRow({ guess }: { guess: GuessResult }) {
  const rank = hitRank(guess)
  const label =
    rank !== null
      ? guess.title
      : guess.outcome === 'timeout'
        ? "Time's up"
        : guess.outcome === 'duplicate'
          ? `${guess.title ?? guess.text} · already on the board`
          : guess.text
  return (
    <li className="flex h-10 items-center gap-3 border-b border-line sm:h-11">
      {rank !== null ? (
        <HitDot rank={rank} />
      ) : (
        <span className="flex h-3.5 w-3.5 flex-none items-center justify-center text-sm font-bold leading-none text-mute">✕</span>
      )}
      <span className={`min-w-0 flex-1 truncate text-[15px] sm:text-base ${rank !== null ? 'font-medium text-ink' : 'text-mute'}`}>{label}</span>
      <span className="font-tech-mono text-[13px] text-mute tabular sm:text-sm">
        {rank !== null && guess.crowdPercent !== null ? formatPercent(guess.crowdPercent) : ''}
      </span>
      <span className={`w-11 text-right font-tech-mono text-base tabular sm:text-lg ${rank !== null ? 'text-ink' : 'text-mute'}`}>
        {rank !== null ? `#${rank}` : '—'}
      </span>
    </li>
  )
}

function TopRow({ item, format, mine }: { item: RevealItem; format: SessionState['category']['metricFormat']; mine: boolean }) {
  const metric = formatMetric(item.metricValue, format)
  return (
    <li className="flex h-10 items-center gap-3 border-b border-line sm:h-11">
      {mine ? <HitDot rank={item.rank} /> : item.rank === 100 ? <TargetDot className="h-3.5 w-3.5" /> : <span className="w-3.5 flex-none" />}
      <span className={`min-w-0 flex-1 truncate text-[15px] sm:text-base ${mine ? 'font-bold' : 'font-medium'}`}>
        {item.title}
        {metric && <span className="ml-2 font-tech-mono text-[13px] font-normal text-mute tabular sm:text-sm">{metric}</span>}
      </span>
      <span className="font-tech-mono text-[13px] text-mute tabular sm:text-sm">{formatPercent(item.crowdPercent)}</span>
      <span className="w-11 text-right font-tech-mono text-base tabular sm:text-lg">#{item.rank}</span>
    </li>
  )
}

/** The data source's credit; "Steam" links to the store, as Steam's terms ask. */
function SourceCredit({ note }: { note: string }) {
  const steam = splitSteamCredit(note)
  return (
    <p className="mt-1">
      {steam ? (
        <>
          {steam.before}
          <a className="link text-ink" href={STEAM_URL} target="_blank" rel="noopener noreferrer">
            {steam.steam}
          </a>
          {steam.after}
        </>
      ) : (
        note
      )}
    </p>
  )
}
