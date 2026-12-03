import { useState, useCallback, useEffect, type ReactNode } from 'react'
import { motion, AnimatePresence, useAnimate, useReducedMotion } from 'framer-motion'
import { GUESS_SECONDS, type SessionState } from '../../../supabase/functions/_shared/contracts.ts'
import { GuessInput } from './components/GuessInput'
import { GuessList } from './components/GuessList'
import { Board } from './components/Board'
import { Header } from './components/Header'
import { HelpModal } from './components/Instructions'
import { Finished } from './components/Finished'
import { ClockRing, Hint, InlineError, Notice, PuzzleHeading } from './components/Daily'
import { DottedBackground } from '../../components/DottedBackground'
import { useDailyGame, type DailyGame, type GuessEvent } from '../../hooks/useDailyGame'
import type { DailyApiError } from '../../lib/dailyApi'
import { expectedVariant } from '../../lib/player'
import { buildShareText, categoryTitle } from '../../lib/share'
import { EASE, T_IN, stagger } from '../../lib/motion'
import { hitRank, isRareFind } from '../../lib/score'
import { playGuess, playHint, playNudge, playReveal, startRiser } from '../../lib/sfx'
import { repeatsGuess } from '../../utils/titleMatcher'

/** How long a finished game's last dot sits on the board before the results come in. */
const RESULTS_DELAY_MS = 1800

export function GamePage({ onPlayClassic }: { onPlayClassic: () => void }) {
  const [helpOpen, setHelpOpen] = useState(false)
  const game = useDailyGame(playReveal)
  const { view } = game
  const closeHelp = useCallback(() => setHelpOpen(false), [])

  // The day rolled over while this tab was open.
  const [stale, setStale] = useState(false)
  const markStale = useCallback(() => setStale(true), [])

  // After the fourth guess lands here, let it be read before the results.
  const [resultsReady, setResultsReady] = useState(false)
  const openPuzzle = () => {
    setStale(false)
    setResultsReady(false)
    game.reload()
  }
  useEffect(() => {
    if (!game.finishedHere) return
    const t = window.setTimeout(() => setResultsReady(true), RESULTS_DELAY_MS)
    return () => clearTimeout(t)
  }, [game.finishedHere])

  const session = view.kind === 'game' ? view.session : null
  const timed = session ? session.variant === 'timed' : expectedVariant(game.anonId) === 'timed'

  let body: ReactNode
  let key: string
  if (view.kind === 'new-puzzle' || (stale && session?.status === 'finished')) {
    key = 'stale'
    body = <NewPuzzleNotice onPlay={openPuzzle} />
  } else if (view.kind === 'loading') {
    key = 'loading'
    body = <p className="pt-[18vh] text-center text-[15px] text-mute" role="status">Loading today's puzzle…</p>
  } else if (view.kind === 'error') {
    key = 'error'
    body = <ErrorNotice error={view.error} onRetry={openPuzzle} />
  } else if (view.session.status === 'finished' && (!game.finishedHere || resultsReady)) {
    key = 'results'
    body = (
      <Finished
        celebrate={game.finishedHere}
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
          hintUsed: view.session.hintUsed,
        })}
        onPlayClassic={onPlayClassic}
        onNextPuzzle={markStale}
      />
    )
  } else {
    key = `game-${view.session.sessionId}`
    body = <PlayView session={view.session} game={game} />
  }

  const isResults = key === 'results'

  return (
    <div className="relative flex min-h-dvh w-full flex-col">
      {!isResults && <DottedBackground fade />}
      <Header onHelp={() => setHelpOpen(true)} wide={isResults} />

      <main className={`relative z-10 flex w-full flex-1 flex-col pb-5 ${isResults ? 'pt-4 sm:pt-5' : 'pt-5 sm:pt-7'}`}>
        <AnimatePresence mode="wait">
          <motion.div
            key={key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className={`mx-auto flex w-full flex-col px-4 ${isResults ? 'max-w-[52rem] sm:px-6' : 'max-w-[32rem]'}`}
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

/** The game: the category and its clue, the input and clock, the board, your guesses. */
function PlayView({ session, game }: { session: SessionState; game: DailyGame }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [verdict, setVerdict] = useState<GuessEvent | null>(null)
  /** A repeat the field turned away, named, so it can say which one. */
  const [repeat, setRepeat] = useState<string | null>(null)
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
    if (g) playGuess(g, { rare: isRareFind(g.crowdPercent) })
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
  const error = game.actionError
  const showHint = () => {
    // Tapping the button took focus (and a phone's keyboard) from the field: give it back.
    if (playing) document.getElementById('guess')?.focus({ preventScroll: true })
    game.showHint().then(shown => shown && playHint())
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: T_IN, ease: EASE }}>
        <PuzzleHeading puzzle={session.puzzle} title={title}>
          <Hint clue={session.anchorClue} loading={game.hinting} onShow={showHint} />
        </PuzzleHeading>
      </motion.header>

      <motion.div
        ref={inputScope}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
        className="relative z-30"
      >
        <GuessInput
          onSubmit={async text => {
            // A repeat costs a guess on the server, so it stops here instead.
            const already = repeatsGuess(text, guesses)
            if (already) {
              setRepeat(already)
              playNudge()
              if (!reduceMotion && inputScope.current) {
                animateInput(inputScope.current, { x: [0, -8, 7, -4, 0] }, { duration: 0.36 })
              }
              return false
            }
            setRepeat(null)
            // A swoop while the guess is on its way; the landing phrase takes over.
            const stop = startRiser()
            return game.guess(text).finally(stop)
          }}
          disabled={!playing}
          busy={game.busy}
          onType={() => repeat && setRepeat(null)}
          placeholder={guesses.length > 0 ? 'Next guess' : 'Type a guess'}
          round={guesses.length}
          adornment={
            timed && playing && session.guessDeadline ? (
              <ClockRing
                key={guesses.length}
                deadline={session.guessDeadline}
                offsetMs={game.offsetMs}
                totalSeconds={session.guessClockSeconds ?? GUESS_SECONDS}
                paused={game.busy}
              />
            ) : undefined
          }
        />
        {repeat ? (
          <InlineError message={`${repeat} is already on the board.`} />
        ) : (
          error && <InlineError message={errorLine(error)} onRetry={game.resync} />
        )}
      </motion.div>

      {/* Sized from the viewport height, so the whole game fits on one screen. */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
        className="mx-auto w-[min(100%,max(12.5rem,calc(100dvh-31.5rem)))]"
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

function NewPuzzleNotice({ onPlay }: { onPlay: () => void }) {
  return (
    <Notice title="A new Dot is out" action={{ label: 'Play it', onClick: onPlay }}>
      That list has closed. Today's is ready.
    </Notice>
  )
}

function ErrorNotice({ error, onRetry }: { error: DailyApiError; onRetry: () => void }) {
  switch (error.code) {
    case 'puzzle_not_live':
      return <NewPuzzleNotice onPlay={onRetry} />
    case 'no_puzzle_today':
      return (
        <Notice title="No Dot yet today" action={{ label: 'Check again', onClick: onRetry }}>
          Today's list is still being put together. Check back soon.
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
