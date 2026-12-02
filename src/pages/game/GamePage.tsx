import { useState, useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { motion, AnimatePresence, useAnimate, useReducedMotion } from 'framer-motion'
import { GUESS_SECONDS, type PuzzleInfo, type SessionState } from '../../../supabase/functions/_shared/contracts.ts'
import { GuessInput } from './components/GuessInput'
import { GuessList } from './components/GuessList'
import { Board } from './components/Board'
import { Header } from './components/Header'
import { HelpModal } from './components/Instructions'
import { Finished } from './components/Finished'
import { GuessClock, InlineError, NextPuzzleCountdown, Notice, PuzzleLine, TargetDot } from './components/Daily'
import { DottedBackground } from '../../components/DottedBackground'
import { useDailyGame, type DailyGame, type GuessEvent } from '../../hooks/useDailyGame'
import type { DailyApiError } from '../../lib/dailyApi'
import { expectedVariant } from '../../lib/player'
import { buildShareText, categoryTitle } from '../../lib/share'
import { EASE, T_IN, stagger } from '../../lib/motion'
import { hitRank, MAX_GUESSES } from '../../lib/score'

/** How long a finished game's last dot sits on the board before the results come in. */
const RESULTS_DELAY_MS = 1800

export function GamePage() {
  const game = useDailyGame()
  const { view } = game
  // Like any daily puzzle, show how to play on the first visit.
  const [helpOpen, setHelpOpen] = useState(() => {
    try {
      return !localStorage.getItem('otd-seen-help')
    } catch {
      return false
    }
  })
  const closeHelp = useCallback(() => {
    setHelpOpen(false)
    try {
      localStorage.setItem('otd-seen-help', '1')
    } catch {
      /* private mode: show it again next time */
    }
  }, [])

  // The day rolled over while this tab was open.
  const [stale, setStale] = useState(false)
  const markStale = useCallback(() => setStale(true), [])

  // After the fourth guess lands here, let it be read before the results.
  const [resultsReady, setResultsReady] = useState(false)
  useEffect(() => {
    if (!game.finishedHere) return
    const t = window.setTimeout(() => setResultsReady(true), RESULTS_DELAY_MS)
    return () => clearTimeout(t)
  }, [game.finishedHere])

  const session = view.kind === 'game' ? view.session : null
  const timed = session ? session.variant === 'timed' : expectedVariant(game.anonId) === 'timed'

  let body: ReactNode
  let key: string
  if (stale && (view.kind === 'start' || session?.status === 'finished')) {
    key = 'stale'
    body = <NewPuzzleNotice />
  } else if (view.kind === 'loading') {
    key = 'loading'
    body = <p className="pt-[18vh] text-center text-[15px] text-mute" role="status">Loading today's puzzle…</p>
  } else if (view.kind === 'error') {
    key = 'error'
    body = <ErrorNotice error={view.error} onRetry={game.reload} />
  } else if (view.kind === 'start') {
    key = 'start'
    body = <StartScreen puzzle={view.puzzle} game={game} timed={timed} onElapsed={markStale} />
  } else if (view.session.status === 'finished' && (!game.finishedHere || resultsReady)) {
    key = 'results'
    body = (
      <Finished
        session={view.session}
        reveal={game.reveal}
        revealError={game.revealError}
        onRetryReveal={game.retryReveal}
        offsetMs={game.offsetMs}
        shareText={buildShareText({
          puzzleNo: view.session.puzzle.puzzleNo,
          category: view.session.category.displayName,
          score: view.session.score,
          guesses: view.session.guesses,
        })}
        onNextPuzzle={markStale}
      />
    )
  } else {
    key = `game-${view.session.sessionId}`
    body = <PlayView session={view.session} game={game} />
  }

  return (
    <div className="relative flex min-h-dvh w-full flex-col">
      <DottedBackground fade />
      <Header onHelp={() => setHelpOpen(true)} />

      <main className="relative z-10 mx-auto flex w-full max-w-[32rem] flex-1 flex-col px-4 pb-5 pt-5 sm:pt-7">
        <AnimatePresence mode="wait">
          <motion.div
            key={key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="flex w-full flex-col"
          >
            {body}
          </motion.div>
        </AnimatePresence>
      </main>

      <HelpModal open={helpOpen} onClose={closeHelp} timed={timed} />
    </div>
  )
}

// ---------------------------------------------------------------------------

/** Before Start: the day's number and date, but not its category. */
function StartScreen({
  puzzle,
  game,
  timed,
  onElapsed,
}: {
  puzzle: PuzzleInfo
  game: DailyGame
  timed: boolean
  onElapsed: () => void
}) {
  return (
    <div className="flex w-full flex-col gap-4">
      <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: T_IN, ease: EASE }}>
        <PuzzleLine puzzle={puzzle} />
        <h1 className="mt-1.5 text-[2rem] font-extrabold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] sm:text-[2.5rem]">
          Today's top 100
        </h1>
        <p className="mt-1.5 text-[15px] text-mute sm:text-base">The category is a secret until you press Start.</p>
      </motion.header>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
      >
        <button
          type="button"
          onClick={game.start}
          disabled={game.starting}
          className="h-12 w-full rounded-full bg-ink text-[17px] font-semibold text-white transition-opacity disabled:opacity-60 sm:h-13"
        >
          {game.starting ? 'Starting…' : 'Start'}
        </button>
        {game.actionError ? (
          <InlineError message={errorLine(game.actionError)} />
        ) : (
          <p className="mt-2.5 text-center text-sm text-mute">
            {timed ? (
              <>
                You get <strong className="font-semibold text-ink">{GUESS_SECONDS} seconds</strong> per guess. The clock starts with the
                category.
              </>
            ) : (
              <>
                {MAX_GUESSES} guesses. Make them count.
              </>
            )}
          </p>
        )}
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
        className="mx-auto w-[min(100%,max(12.5rem,calc(100dvh-27rem)))]"
      >
        <Board guesses={[]} category={{ metricLabel: null, metricFormat: 'none' }} activeIndex={null} onActiveChange={noop} toast={null} />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(2) }}
        className="text-center"
      >
        <NextPuzzleCountdown endsAt={puzzle.endsAt} offsetMs={game.offsetMs} onElapsed={onElapsed} />
      </motion.div>
    </div>
  )
}

const noop = () => {}

/** The game: the category and its clue, the input and clock, the board, your guesses. */
function PlayView({ session, game }: { session: SessionState; game: DailyGame }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [verdict, setVerdict] = useState<GuessEvent | null>(null)
  const [inputScope, animateInput] = useAnimate()
  const reduceMotion = useReducedMotion()
  const { guesses, category } = session
  const playing = session.status === 'playing'
  const timed = session.variant === 'timed'

  // Each guess the server records: its verdict on the board for a moment,
  // and a shake of the field if it scored nothing.
  const event = game.lastEvent
  useEffect(() => {
    if (!event) return
    setVerdict(event)
    const g = guesses[event.index]
    if (g && hitRank(g) === null && !reduceMotion && inputScope.current) {
      animateInput(inputScope.current, { x: [0, -10, 9, -6, 4, 0] }, { duration: 0.42, delay: 0.2 })
    }
    const t = window.setTimeout(() => setVerdict(null), 2600)
    return () => clearTimeout(t)
    // Only a new event should trigger this, not new guesses or animation handles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event])

  const toast = verdict && guesses[verdict.index] ? { id: verdict.id, guess: guesses[verdict.index] } : null
  const title = categoryTitle(category.displayName)
  const guessed = useMemo(
    () => guesses.flatMap(g => [g.text, g.title ?? '']).filter(Boolean),
    [guesses],
  )
  const error = game.actionError

  return (
    <div className="flex w-full flex-col gap-4">
      <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: T_IN, ease: EASE }}>
        <PuzzleLine puzzle={session.puzzle} />
        <h1
          className={`mt-1.5 font-extrabold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] ${
            title.length > 22 ? 'text-[1.75rem] sm:text-[2rem]' : 'text-[2rem] sm:text-[2.5rem]'
          }`}
        >
          {title}
        </h1>
        <p className="mt-2 flex items-start gap-2 text-[15px] font-semibold leading-snug sm:text-base">
          <TargetDot className="mt-[3px] h-4 w-4" />
          <span>{session.anchorClue}</span>
        </p>
      </motion.header>

      <motion.div
        ref={inputScope}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
        className="relative z-30"
      >
        <GuessInput
          onSubmit={game.guess}
          disabled={!playing}
          busy={game.busy}
          placeholder={guesses.length > 0 ? 'Next guess' : 'Type a guess'}
          pool={session.suggestionPool}
          exclude={guessed}
          round={guesses.length}
        />
        {timed && playing && session.guessDeadline && (
          <GuessClock deadline={session.guessDeadline} offsetMs={game.offsetMs} totalSeconds={GUESS_SECONDS} paused={game.busy} />
        )}
        {error && <InlineError message={errorLine(error)} onRetry={game.resync} />}
      </motion.div>

      {/* Sized from the viewport height, so the whole game fits on one screen. */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
        className={`mx-auto ${timed ? 'w-[min(100%,max(12.5rem,calc(100dvh-33rem)))]' : 'w-[min(100%,max(12.5rem,calc(100dvh-31.5rem)))]'}`}
      >
        <Board guesses={guesses} category={category} activeIndex={activeIndex} onActiveChange={setActiveIndex} toast={toast} />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(2) }}
      >
        <GuessList
          guesses={guesses}
          category={category}
          score={session.score}
          activeIndex={activeIndex}
          onActiveChange={setActiveIndex}
        />
      </motion.div>
    </div>
  )
}

function errorLine(error: DailyApiError): string {
  if (error.code === 'network') return "Couldn't reach the server."
  if (error.code === 'internal') return 'Something went wrong on our side.'
  return error.message
}

function NewPuzzleNotice() {
  return (
    <Notice title="A new puzzle is out" action={{ label: 'Play it', onClick: () => window.location.reload() }}>
      Today's list has closed. A fresh one is ready.
    </Notice>
  )
}

function ErrorNotice({ error, onRetry }: { error: DailyApiError; onRetry: () => void }) {
  switch (error.code) {
    case 'puzzle_not_live':
      return <NewPuzzleNotice />
    case 'no_puzzle_today':
      return (
        <Notice title="No puzzle today" action={{ label: 'Check again', onClick: onRetry }}>
          We're putting the next list together. Come back a little later.
        </Notice>
      )
    default:
      return (
        <Notice title="Can't reach the game" action={{ label: 'Try again', onClick: onRetry }}>
          {error.code === 'network'
            ? 'Check your connection and try again.'
            : 'Something went wrong on our side. Try again in a moment.'}
        </Notice>
      )
  }
}
