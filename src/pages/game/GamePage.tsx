import { useState, useCallback, useEffect, useRef } from 'react'
import { motion, AnimatePresence, useAnimate, useReducedMotion } from 'framer-motion'
import { GuessInput } from './components/GuessInput'
import { ResultsFeed } from './components/ResultsFeed'
import { StatsRow } from './components/StatsRow'
import { Board } from './components/Board'
import { Header } from './components/Header'
import { HelpModal } from './components/Instructions'
import { Finished } from './components/Finished'
import { DottedBackground } from '../../components/DottedBackground'
import { useSupabase, type Category } from '../../hooks/useSupabase'
import { useGame } from '../../hooks/useGame'
import { useAnonymousId } from '../../hooks/useAnonymousId'
import { useUserStats } from '../../hooks/useUserStats'
import { useGuessStats } from '../../hooks/useGuessStats'
import { useReveal, type RevealState } from '../../hooks/useReveal'
import { challengeNumber, longDate, placeholderFor, shortDate } from '../../lib/daily'
import type { Guess } from '../../types/game'
import { EASE, T_IN, stagger } from '../../lib/motion'
import { calculateScore, MAX_GUESSES, MAX_SCORE, ON_THE_DOT } from '../../lib/score'

interface GameState {
  guesses: Guess[]
  remainingGuesses: number
  isGameOver: boolean
  currentCategory: Category
}

const freshGame = (category: Category): GameState => ({
  guesses: [],
  remainingGuesses: MAX_GUESSES,
  isGameOver: false,
  currentCategory: category,
})

/** Spoiler-free share text: the bottom two rows of the board, then the ranks. */
function buildShareText(guesses: Guess[], category: string): string {
  const score = calculateScore(guesses)
  const hits = new Set(guesses.filter(g => g.isInTop100 && g.rank).map(g => g.rank!))
  const row = (from: number) =>
    Array.from({ length: 10 }, (_, i) => {
      const rank = from + i
      if (!hits.has(rank)) return '⚪'
      return rank >= ON_THE_DOT ? '🔴' : '🟠'
    }).join('')
  const ranks = guesses.map(g => (g.isInTop100 && g.rank ? `#${g.rank}` : '✕')).join(' ')

  return [
    `on the dot · top 100 ${category}`,
    `${score} / ${MAX_SCORE}`,
    '',
    row(81),
    row(91),
    ranks,
    '',
    'https://www.playonthedot.com',
  ].join('\n')
}

/** Sentence case for a category, keeping acronyms upper case. */
function displayTitle(category: string): string {
  const text = category.replace(/\bespn\b/g, 'ESPN')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function GamePage() {
  const { checkRank, getRandomCategory } = useSupabase()
  const { initializeUser } = useGame()
  const userId = useAnonymousId()
  const { savePlay, loadStats, loadCategoryStats, stats, categoryStats } = useUserStats(userId)
  const { getGuessCount, incrementGuessCount } = useGuessStats()
  const [gameState, setGameState] = useState<GameState>(() => freshGame('grossing movies'))
  const [showResults, setShowResults] = useState(false)
  const [hasSeenFinished, setHasSeenFinished] = useState(false)
  const [streak, setStreak] = useState(0)
  const [maxStreak, setMaxStreak] = useState(0)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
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
  const [revealTrigger, setRevealTrigger] = useState<{ id: number; index: number; to: number } | null>(null)
  const rawReveal = useReveal(revealTrigger)
  // Until the hook catches up with a new guess, treat that guess as not yet revealed,
  // so nothing (dot, score) shows early for a frame.
  const revealIndex = revealTrigger?.index ?? null
  const reveal: RevealState | null =
    revealIndex === null
      ? null
      : rawReveal && rawReveal.index === revealIndex
        ? rawReveal
        : { index: revealIndex, pos: 0, done: false }
  const revealing = !!reveal && !reveal.done
  const resultsTimer = useRef<number | null>(null)
  const [inputScope, animateInput] = useAnimate()
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const newUserId = initializeUser()
    if (newUserId) loadStats()
  }, [initializeUser, loadStats])

  useEffect(() => {
    loadCategoryStats(gameState.currentCategory)
  }, [gameState.currentCategory, loadCategoryStats])

  useEffect(() => {
    setGameState(prev => ({ ...prev, currentCategory: getRandomCategory() }))
  }, [getRandomCategory])

  useEffect(() => {
    if (stats) {
      setStreak(stats.current_streak || 0)
      setMaxStreak(stats.max_streak || 0)
    }
  }, [stats])

  useEffect(() => () => {
    if (resultsTimer.current) clearTimeout(resultsTimer.current)
  }, [])

  // When a reveal lands: a miss shakes the input; the last guess opens results.
  const landedIndex = reveal?.done ? reveal.index : null
  useEffect(() => {
    if (landedIndex === null) return
    const guess = gameState.guesses[landedIndex]
    if (guess && !guess.isInTop100 && !reduceMotion && inputScope.current) {
      animateInput(inputScope.current, { x: [0, -10, 9, -6, 4, 0] }, { duration: 0.42 })
    }
    if (gameState.isGameOver && landedIndex === gameState.guesses.length - 1 && !hasSeenFinished) {
      resultsTimer.current = window.setTimeout(() => setShowResults(true), 1600)
    }
    // Only when a new reveal lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landedIndex, revealTrigger])

  const handleActiveChange = useCallback((index: number | null) => {
    setActiveIndex(index)
  }, [])

  const handleGuess = useCallback(async (guess: string) => {
    if (gameState.remainingGuesses === 0 || gameState.isGameOver) return

    const result = await checkRank(guess, gameState.currentCategory, gameState.guesses.map(g => g.originalTitle))
    const countKey = result.isMatch ? result.title : guess.toLowerCase()
    const currentCount = await getGuessCount(countKey, gameState.currentCategory)
    await incrementGuessCount(countKey, gameState.currentCategory)

    const newGuess: Guess = result.isMatch
      ? {
          item: guess,
          originalTitle: result.title,
          rank: result.rank,
          isInTop100: true,
          guessCount: currentCount + 1,
          aliases: result.aliases,
        }
      : {
          item: guess,
          originalTitle: guess,
          rank: undefined,
          isInTop100: false,
          guessCount: currentCount + 1,
          aliases: [],
        }

    const newGuesses = [...gameState.guesses, newGuess]
    const isGameOver = newGuesses.length >= MAX_GUESSES

    setGameState(prev => ({
      ...prev,
      guesses: [...prev.guesses, newGuess],
      remainingGuesses: prev.remainingGuesses - 1,
      isGameOver: prev.remainingGuesses - 1 === 0,
    }))
    setActiveIndex(null)
    setRevealTrigger({ id: Date.now(), index: newGuesses.length - 1, to: newGuess.rank ?? 0 })

    if (isGameOver) {
      savePlay(calculateScore(newGuesses), gameState.currentCategory, newGuesses).then(() => {
        loadStats()
        loadCategoryStats(gameState.currentCategory)
      })
    }
  }, [gameState, checkRank, getGuessCount, incrementGuessCount, savePlay, loadStats, loadCategoryStats])

  const startNewGame = useCallback(() => {
    if (resultsTimer.current) clearTimeout(resultsTimer.current)
    setRevealTrigger(null)
    setGameState(freshGame(getRandomCategory()))
    setShowResults(false)
    setHasSeenFinished(false)
    setActiveIndex(null)
  }, [getRandomCategory])

  const handleShare = useCallback(() => {
    navigator.clipboard
      .writeText(buildShareText(gameState.guesses, gameState.currentCategory))
      .catch(err => console.error('Failed to copy results:', err))
  }, [gameState.guesses, gameState.currentCategory])

  const score = calculateScore(gameState.guesses)
  // The score on screen waits for the reveal to land.
  const shownScore = calculateScore(gameState.guesses.filter((_, i) => !(revealing && i === reveal!.index)))
  const today = new Date()
  const hasGuesses = gameState.guesses.length > 0
  const inProgress = hasGuesses && !gameState.isGameOver

  const title = displayTitle(gameState.currentCategory)

  return (
    <div className="relative flex min-h-dvh w-full flex-col">
      <DottedBackground fade />
      <Header inProgress={inProgress} onNewCategory={startNewGame} onHelp={() => setHelpOpen(true)} />

      <main className="relative z-10 mx-auto flex w-full max-w-[32rem] flex-1 flex-col px-4 pb-4 pt-4 sm:pt-6 [@media(max-height:720px)]:pt-3">
        <AnimatePresence mode="wait">
          {!showResults ? (
            <motion.div
              key={`game-${gameState.currentCategory}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="flex w-full flex-col gap-4 sm:gap-5 [@media(max-height:720px)]:gap-3"
            >
              <motion.header
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE }}
              >
                {/* The shared daily challenge */}
                <div className="flex items-center justify-between gap-3 text-[13px]">
                  <p className="min-w-0 truncate">
                    <span className="font-bold">No. {challengeNumber(today)}</span>
                    <span className="text-mute">
                      {' · '}
                      <span className="hidden sm:inline">{longDate(today)}</span>
                      <span className="sm:hidden">{shortDate(today)}</span>
                    </span>
                  </p>
                  <Streak streak={streak} best={maxStreak} />
                </div>

                <h1
                  className={`mt-2 font-extrabold leading-[1.04] tracking-[-0.025em] [text-wrap:balance] ${
                    gameState.currentCategory.length > 22 ? 'text-[1.75rem] sm:text-[2.1rem]' : 'text-[2rem] sm:text-[2.6rem]'
                  }`}
                >
                  {title}
                </h1>
                <p className="mt-1.5 text-[15px] text-mute sm:text-base">Guess as close to the target rank as possible.</p>
              </motion.header>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
              >
                <StatsRow score={shownScore} guessesLeft={gameState.remainingGuesses} />
              </motion.div>

              <motion.div
                ref={inputScope}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(2) }}
              >
                {gameState.isGameOver && hasSeenFinished ? (
                  <button
                    type="button"
                    onClick={() => setShowResults(true)}
                    className="h-12 w-full rounded-full bg-ink text-[17px] font-semibold text-white sm:h-13"
                  >
                    See results
                  </button>
                ) : (
                  <GuessInput
                    onSubmit={handleGuess}
                    disabled={gameState.isGameOver || revealing}
                    placeholder={placeholderFor(gameState.currentCategory)}
                  />
                )}
              </motion.div>

              {/* The centrepiece. Sized from the viewport height so the game fits one screen. */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(2) }}
                className="mx-auto w-[min(100%,max(12.5rem,calc(100dvh-31.5rem)))] sm:w-[min(100%,max(12.5rem,calc(100dvh-32rem)))]"
              >
                <Board guesses={gameState.guesses} activeIndex={activeIndex} onActiveChange={handleActiveChange} reveal={reveal} />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(3) }}
              >
                <ResultsFeed guesses={gameState.guesses} reveal={reveal} activeIndex={activeIndex} onActiveChange={handleActiveChange} />
              </motion.div>
            </motion.div>
          ) : (
            <motion.div
              key="results"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: T_IN, ease: EASE }}
              className="flex w-full justify-center"
            >
              <Finished
                score={score}
                streak={streak}
                maxStreak={maxStreak}
                onPlayAgain={startNewGame}
                onShare={handleShare}
                onClose={() => {
                  setShowResults(false)
                  setHasSeenFinished(true)
                }}
                categoryStats={categoryStats}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <HelpModal open={helpOpen} onClose={closeHelp} />
    </div>
  )
}

/** The streak: a flame that warms up with the count, and your best beside it. */
function Streak({ streak, best }: { streak: number; best: number }) {
  if (streak <= 0 && best <= 0) return null
  const lit = streak > 0
  return (
    <p className="flex flex-none items-center gap-1.5" title={`Current streak ${streak}, best ${best}`}>
      <svg viewBox="0 0 12 14" className="h-4 w-3.5" aria-hidden>
        <path
          d="M6 .5c.5 2.2 2.1 3.3 3.3 4.9A5 5 0 0 1 6 13.5a5 5 0 0 1-4.9-6.1C1.5 5.6 2.6 4.7 3.3 3.6c.2 1 .7 1.8 1.5 2.2C4.6 3.6 5 1.9 6 .5Z"
          fill={lit ? (streak >= 7 ? 'var(--color-dot)' : 'var(--color-heat-3)') : 'var(--color-faint)'}
        />
      </svg>
      <span className="font-bold tabular">{streak}</span>
      <span className="text-mute">
        day streak{best > streak ? <span className="hidden sm:inline"> · best {best}</span> : null}
      </span>
    </p>
  )
}
