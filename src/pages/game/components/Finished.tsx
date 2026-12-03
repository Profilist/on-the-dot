import { useCallback, useEffect, useRef, useState } from 'react'
import type { GuessResult, RevealResponse, SessionState } from '../../../../supabase/functions/_shared/contracts.ts'
import type { DailyApiError } from '../../../lib/dailyApi'
import { closestFirst, heatColor, hitRank, isOnTheDot, MAX_SCORE, scoreTitle } from '../../../lib/score'
import { formatMetric, formatPercent } from '../../../lib/metric'
import { asOfLabel, puzzleDateLabel } from '../../../lib/clock'
import { categoryTitle, splitSteamCredit, STEAM_URL } from '../../../lib/share'
import { BADGE_OVER, earnsBadge } from '../../../lib/constellation'
import { rememberDot, toSavedDot, type SavedDot } from '../../../lib/dots'
import { preloadDotCard, saveDotCard } from '../../../lib/dotCard'
import { playCopied, playResults } from '../../../lib/sfx'
import { dotName } from '../../../lib/terms'
import { Board } from './Board'
import { Badge } from './Constellation'
import { InlineError, NextPuzzleCountdown, PuzzleHeading } from './Daily'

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
  onPlayClassic: () => void
  onNextPuzzle: () => void
}

const ROW = 'grid gap-y-3 border-t border-line py-5 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-x-6 sm:py-6'
const LABEL = 'font-tech-mono text-sm text-mute'
const RESULT_ACTION = 'inline-flex min-h-10 items-center gap-1.5 text-[13px] font-semibold text-ink underline-offset-4 hover:underline'

/** The day's constellation, score, guesses, and badge collection. */
export function Finished({ session, reveal, revealError, onRetryReveal, offsetMs, shareText, celebrate = false, onNextPuzzle, onPlayClassic }: FinishedProps) {
  const { category, guesses, score, puzzle } = session
  const title = categoryTitle(category.displayName)
  const word = scoreTitle(score)

  // Your four notes, then the day's chord, once, as the results come in.
  useEffect(() => {
    if (celebrate) playResults(guesses, score)
    // Only on arrival, not when the session object refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrate])

  // Today's Dot joins the collection on this device.
  const [dots] = useState<SavedDot[]>(() =>
    rememberDot(toSavedDot({ puzzleNo: puzzle.puzzleNo, puzzleDate: puzzle.puzzleDate, category: title, score, guesses, hintUsed: session.hintUsed })),
  )

  useEffect(preloadDotCard, [])

  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  // Your hits with today's crowd share, now that the list is out.
  const crowdByTitle = new Map(reveal?.items.map((i) => [i.title, i.crowdPercent]) ?? [])
  const shown: GuessResult[] = guesses.map((g) =>
    g.outcome === 'hit' && g.title !== null && crowdByTitle.has(g.title) ? { ...g, crowdPercent: crowdByTitle.get(g.title)! } : g,
  )

  const ranks = guesses.map(hitRank)
  const card = {
    puzzleNo: puzzle.puzzleNo,
    dateLabel: puzzleDateLabel(puzzle.puzzleDate, 'dated'),
    category: title,
    score,
    title: word,
    hintUsed: session.hintUsed,
    ranks,
  }

  return (
    <article className="w-full border-b-[3px] border-ink">
      {/* A newspaper heads its page with a strip and a heavy rule; the day's story runs under it. */}
      <div className="flex items-baseline justify-between gap-3 border-b-[3px] border-ink pb-1.5 text-[11px] font-bold uppercase tracking-[0.2em]">
        <span>Results</span>
        <span className="font-semibold text-mute">On the Dot · Daily</span>
      </div>

      <header className="pb-3 pt-3 [overflow-wrap:anywhere] sm:pb-4 sm:pt-4">
        <PuzzleHeading puzzle={puzzle} title={title} />
      </header>

      <section aria-label="Your Dot" className="grid items-center gap-3 pb-3 sm:grid-cols-[minmax(0,min(56%,25rem))_minmax(0,1fr)] sm:gap-6 sm:pb-5 lg:gap-10">
        <div className="w-full max-w-[25rem] bg-[#f4f3ef] p-2.5 sm:p-3">
          <Board
            guesses={shown}
            category={category}
            activeIndex={activeIndex}
            onActiveChange={setActiveIndex}
            toast={null}
            foundByRank={reveal?.foundByRank ?? null}
            constellation
          />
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
              {!session.hintUsed && <span className="font-tech-mono text-xs text-mute sm:text-sm">No hint</span>}
            </p>
          </div>
          <Placing reveal={reveal} />
          <div className="mt-1 flex flex-wrap gap-x-4 sm:mt-2">
            <ShareButton text={shareText} />
            <SaveButton card={card} />
            <button type="button" className={RESULT_ACTION} onClick={onPlayClassic}>Play Unlimited</button>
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
                <th scope="col" className="w-20 pb-2 text-right font-normal sm:w-24">Found by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {closestFirst(shown).map(({ g, i }) => (
                <YourGuessRow key={i} guess={g} format={category.metricFormat} />
              ))}
            </tbody>
          </table>
          {revealError && <InlineError message="Couldn't load today's numbers." onRetry={onRetryReveal} />}
        </div>
      </section>

      <Badges dots={dots} today={puzzle.puzzleNo} />

      <footer className={ROW}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 sm:col-start-2">
          <NextPuzzleCountdown endsAt={puzzle.endsAt} offsetMs={offsetMs} onElapsed={onNextPuzzle} />
          <div className="min-w-0 text-xs leading-5 text-mute [overflow-wrap:anywhere]">
            <p>Numbers as of {asOfLabel(category.asOf)}.</p>
            {category.sourceNote && <SourceCredit note={category.sourceNote} />}
          </div>
        </div>
      </footer>
    </article>
  )
}

/** Where you placed among today's players in your variant, in one line. */
function Placing({ reveal }: { reveal: RevealResponse | null }) {
  if (!reveal) return null
  const { players, yourPercentile } = reveal.crowd
  return (
    <p className="mt-1.5 text-sm leading-5 text-mute">
      {players <= 1 ? (
        "You're the first to finish today."
      ) : (
        <>
          At or above <span className="font-semibold text-ink tabular">{formatPercent(yourPercentile)}</span> of{' '}
          <span className="tabular">{players.toLocaleString()}</span> players today
        </>
      )}
    </p>
  )
}

const RECENT_BADGES = 4

function Badges({ dots, today }: { dots: SavedDot[]; today: number }) {
  const [showAll, setShowAll] = useState(false)
  const earned = dots.filter((d) => earnsBadge(d.score)).reverse()
  const visible = showAll ? earned : earned.slice(0, RECENT_BADGES)

  return (
    <section aria-labelledby="badges" className={ROW}>
      <h2 id="badges" className={LABEL}>Badges</h2>
      <div className="min-w-0">
        {earned.length === 0 ? (
          <p className="text-sm text-mute">Score over {BADGE_OVER} to earn your first badge.</p>
        ) : (
          <ol id="badge-collection" role="list" aria-label="Your badges, newest first" className="grid grid-cols-[repeat(4,minmax(0,4.25rem))] gap-x-2 gap-y-4 sm:grid-cols-[repeat(auto-fill,4.25rem)] sm:gap-x-4">
            {visible.map((d) => {
              const isToday = d.puzzleNo === today
              return (
                <li key={d.puzzleNo} className="flex flex-col items-center gap-1">
                  <Badge
                    ranks={d.ranks}
                    score={d.score}
                    label={`${dotName(d.puzzleNo)}, ${d.score} of ${MAX_SCORE}, unlocked ${puzzleDateLabel(d.puzzleDate, 'dated')}${isToday ? ', today' : ''}`}
                  />
                  <span className="flex flex-col text-center font-tech-mono text-xs leading-tight text-mute tabular" aria-hidden>
                    <span className="text-ink">{d.score}</span>
                    <time dateTime={d.puzzleDate}>{isToday ? 'Today' : puzzleDateLabel(d.puzzleDate, 'short')}</time>
                  </span>
                </li>
              )
            })}
          </ol>
        )}
        {earned.length > RECENT_BADGES && (
          <button
            type="button"
            aria-expanded={showAll}
            aria-controls="badge-collection"
            onClick={() => setShowAll((open) => !open)}
            className="link mt-3 min-h-9 text-sm text-mute hover:text-ink"
          >
            {showAll ? 'Show fewer badges' : `Show all ${earned.length} badges`}
          </button>
        )}
      </div>
    </section>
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
      className={RESULT_ACTION}
    >
      <span aria-live="polite" className="whitespace-nowrap">
        {state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : 'Share your Dot'}
      </span>
      {state === 'idle' && (
        <svg viewBox="0 0 24 24" className="size-4 flex-none" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 3v12" />
          <path d="m7 8 5-5 5 5" />
          <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
        </svg>
      )}
    </button>
  )
}

/** The card as a picture, for a story or a camera roll. */
function SaveButton({ card }: { card: Parameters<typeof saveDotCard>[0] }) {
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle')
  const timer = useRef(0)

  const save = useCallback(async () => {
    if (state === 'busy') return
    clearTimeout(timer.current)
    setState('busy')
    try {
      const how = await saveDotCard(card)
      setState(how === 'saved' ? 'saved' : 'idle')
      if (how === 'saved') playCopied()
    } catch (err) {
      // Closing the share sheet is not a failure.
      setState(err instanceof DOMException && err.name === 'AbortError' ? 'idle' : 'failed')
    }
    timer.current = window.setTimeout(() => setState('idle'), 2000)
  }, [card, state])

  return (
    <button
      type="button"
      onClick={save}
      aria-busy={state === 'busy'}
      className={RESULT_ACTION}
    >
      <span aria-live="polite" className="whitespace-nowrap">
        {state === 'saved' ? 'Saved' : state === 'failed' ? "Couldn't save" : state === 'busy' ? 'Saving…' : 'Save image'}
      </span>
      {state === 'idle' && (
        <svg viewBox="0 0 24 24" className="size-4 flex-none" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="4" y="4" width="16" height="16" rx="2.5" />
          <circle cx="9" cy="9.5" r="1.6" />
          <path d="m20 15-4.5-4.5L8 18" />
        </svg>
      )}
    </button>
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

function YourGuessRow({ guess, format }: { guess: GuessResult; format: SessionState['category']['metricFormat'] }) {
  const rank = hitRank(guess)
  const metric = rank !== null ? formatMetric(guess.metricValue, format) : null
  const found = rank !== null && guess.crowdPercent !== null ? formatPercent(guess.crowdPercent) : '—'
  const label =
    rank !== null
      ? guess.title
      : guess.outcome === 'timeout'
        ? "Time's up"
        : guess.outcome === 'duplicate'
          ? `${guess.title ?? guess.text} · already on the board`
          : guess.text
  return (
    <tr>
      <th scope="row" className={`py-2 pr-2 text-left font-normal ${rank === null ? 'text-mute' : 'text-ink'}`}>
        <span className="flex items-baseline gap-2.5">
          <span className="inline-flex w-3 flex-none items-center justify-center self-start pt-1.5" aria-hidden>
            {rank !== null ? <HitDot rank={rank} /> : <span className="text-xs leading-none">×</span>}
          </span>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {label}
            {metric && <span className="ml-2 inline-block font-tech-mono text-xs text-mute tabular">{metric}</span>}
          </span>
        </span>
      </th>
      <td className={`text-right font-tech-mono tabular ${rank === null ? 'text-mute' : 'text-ink'}`}>
        {rank !== null ? `#${rank}` : '—'}
      </td>
      <td className="text-right font-tech-mono text-mute tabular">{found}</td>
    </tr>
  )
}

/** The data source's credit; "Steam" links to the store, as Steam's terms ask. */
function SourceCredit({ note }: { note: string }) {
  const steam = splitSteamCredit(note)
  return (
    <p>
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
