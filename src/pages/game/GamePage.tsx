import { useState, useCallback, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { GuessInput } from './components/GuessInput'
import { GuessSlots } from './components/GuessSlots'
import { Board } from './components/Board'
import { GameBar } from './components/GameBar'
import { Finished } from './components/Finished'
import { DottedBackground } from '../../components/DottedBackground'
import { useSupabase, type Category } from '../../hooks/useSupabase'
import { useGame } from '../../hooks/useGame'
import { useAnonymousId } from '../../hooks/useAnonymousId'
import { useUserStats } from '../../hooks/useUserStats'
import { useGuessStats } from '../../hooks/useGuessStats'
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
  const [helpOpen, setHelpOpen] = useState(false)
  const flashTimers = useRef<number[]>([])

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

  useEffect(() => () => flashTimers.current.forEach(clearTimeout), [])

  // After a guess lands, raise its dot for a moment so you see where it went.
  const flash = useCallback((index: number) => {
    flashTimers.current.forEach(clearTimeout)
    flashTimers.current = [
      window.setTimeout(() => setActiveIndex(index), 450),
      window.setTimeout(() => setActiveIndex(cur => (cur === index ? null : cur)), 2600),
    ]
  }, [])

  const handleActiveChange = useCallback((index: number | null) => {
    flashTimers.current.forEach(clearTimeout)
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
    flash(newGuesses.length - 1)

    if (isGameOver) {
      // Let the last dot land and be read before the results come in.
      window.setTimeout(() => setShowResults(true), 1800)
      savePlay(calculateScore(newGuesses), gameState.currentCategory, newGuesses).then(() => {
        loadStats()
        loadCategoryStats(gameState.currentCategory)
      })
    }
  }, [gameState, checkRank, getGuessCount, incrementGuessCount, savePlay, loadStats, loadCategoryStats, flash])

  const startNewGame = useCallback(() => {
    flashTimers.current.forEach(clearTimeout)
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
  const hasGuesses = gameState.guesses.length > 0
  const inProgress = hasGuesses && !gameState.isGameOver

  return (
    <div className="relative flex min-h-dvh w-full flex-col px-4">
      <DottedBackground fade />

      <GameBar
        guesses={gameState.guesses}
        inProgress={inProgress}
        onNewCategory={startNewGame}
        helpOpen={helpOpen}
        onHelpChange={setHelpOpen}
        category={gameState.currentCategory}
      />

      <main className="relative z-10 mx-auto flex w-full max-w-[60rem] flex-1 items-center pb-5 pt-[4.75rem] sm:pt-24 lg:pb-10">
        <AnimatePresence mode="wait">
          {!showResults ? (
            <motion.div
              key={`game-${gameState.currentCategory}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: EASE }}
              className="grid w-full grid-cols-1 gap-y-4 [grid-template-areas:'head'_'board'_'input'_'slots']
                         lg:grid-cols-[minmax(0,21rem)_auto] lg:grid-rows-[auto_auto_1fr] lg:justify-between lg:gap-x-16 lg:gap-y-6
                         lg:[grid-template-areas:'head_board'_'input_board'_'slots_board']"
            >
              <motion.header
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE }}
                className="[grid-area:head]"
              >
                <p className="font-tech-mono text-xs text-mute sm:text-sm">top 100</p>
                <h1 className="mt-0.5 text-3xl font-medium leading-[1.05] tracking-[-0.02em] [text-wrap:balance] sm:text-4xl lg:text-5xl">
                  {gameState.currentCategory}
                </h1>
              </motion.header>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
                className="[grid-area:input]"
              >
                {gameState.isGameOver && hasSeenFinished ? (
                  <button
                    type="button"
                    onClick={() => setShowResults(true)}
                    className="h-13 w-full rounded-2xl bg-ink text-lg text-white transition-colors duration-150 ease-dot hover:bg-black sm:h-14"
                  >
                    see results
                  </button>
                ) : (
                  <GuessInput
                    onSubmit={handleGuess}
                    disabled={gameState.isGameOver}
                    placeholder={hasGuesses ? 'next guess' : 'type a guess'}
                  />
                )}
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(2) }}
                className="[grid-area:slots]"
              >
                <GuessSlots
                  guesses={gameState.guesses}
                  score={score}
                  activeIndex={activeIndex}
                  onActiveChange={handleActiveChange}
                />
              </motion.div>

              {/* Sized from the viewport height, so the whole game fits on one screen. */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
                className="w-[min(100%,max(15rem,calc(100dvh-26.5rem)))] justify-self-center [grid-area:board]
                           lg:w-[min(34rem,max(20rem,calc(100dvh-12rem)))] lg:justify-self-end"
              >
                <Board guesses={gameState.guesses} activeIndex={activeIndex} onActiveChange={handleActiveChange} />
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
    </div>
  )
}
