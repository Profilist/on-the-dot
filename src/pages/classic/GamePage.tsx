import { useState, useCallback, useEffect, useRef } from 'react'
import { motion, AnimatePresence, useAnimate, useReducedMotion } from 'framer-motion'
import { GuessInput } from './components/GuessInput'
import { GuessList } from './components/GuessList'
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
import { challengeNumber, longDate, shortDate } from '../../lib/daily'
import type { Guess } from '../../types/game'
import { EASE, T_IN, stagger } from '../../lib/motion'
import { calculateScore, MAX_GUESSES, MAX_SCORE, ON_THE_DOT } from '../../lib/classicScore'
import { playGuess, playNudge, playResults, playReveal, startRiser } from '../../lib/sfx'
import { repeatsGuess } from '../../utils/titleMatcher'
import { InlineError } from '../../components/InlineError'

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

/** A guess as the sound layer reads one: the daily game's shape. */
const asResult = (g: Guess) => ({ outcome: g.isInTop100 ? ('hit' as const) : ('miss' as const), rank: g.rank ?? null })

/** Sentence case for a category, keeping acronyms upper case. */
function displayTitle(category: string): string {
  const text = category.replace(/\bespn\b/g, 'ESPN')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function GamePage({ onOpenDaily }: { onOpenDaily: () => void }) {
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
  /** A repeat the field turned away, named, so it can say which one. */
  const [repeat, setRepeat] = useState<string | null>(null)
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
  const flashTimers = useRef<number[]>([])
  const [verdict, setVerdict] = useState<{ id: number; index: number } | null>(null)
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

  useEffect(() => () => flashTimers.current.forEach(clearTimeout), [])

  // After a guess lands, stick its verdict on the board for a moment.
  const flash = useCallback((index: number) => {
    flashTimers.current.forEach(clearTimeout)
    setVerdict({ id: Date.now(), index })
    flashTimers.current = [window.setTimeout(() => setVerdict(null), 2600)]
  }, [])

  const handleActiveChange = useCallback((index: number | null) => {
    setActiveIndex(index)
  }, [])

  const handleGuess = useCallback(async (guess: string): Promise<boolean> => {
    if (gameState.remainingGuesses === 0 || gameState.isGameOver) return false

    // A repeat would come back as a miss and cost the guess, so it stops here.
    const already = repeatsGuess(guess, gameState.guesses.map(g => ({
      text: g.item,
      title: g.isInTop100 ? g.originalTitle : null,
      aliases: g.aliases,
    })))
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
    const stopRiser = startRiser()
    const result = await checkRank(guess, gameState.currentCategory, gameState.guesses.map(g => g.originalTitle)).finally(stopRiser)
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
    playGuess(asResult(newGuess), { rare: newGuess.isInTop100 && currentCount === 0 })
    if (!newGuess.isInTop100 && !reduceMotion && inputScope.current) {
      animateInput(inputScope.current, { x: [0, -10, 9, -6, 4, 0] }, { duration: 0.42, delay: 0.2 })
    }

    if (isGameOver) {
      // Let the last dot land and be read before the results come in.
      window.setTimeout(() => {
        setShowResults(true)
        playResults(newGuesses.map(asResult), calculateScore(newGuesses))
      }, 1800)
      savePlay(calculateScore(newGuesses), gameState.currentCategory, newGuesses).then(() => {
        loadStats()
        loadCategoryStats(gameState.currentCategory)
      })
    }
    return true
  }, [gameState, checkRank, getGuessCount, incrementGuessCount, savePlay, loadStats, loadCategoryStats, flash, reduceMotion, animateInput, inputScope])

  const startNewGame = useCallback(() => {
    flashTimers.current.forEach(clearTimeout)
    setGameState(freshGame(getRandomCategory()))
    setShowResults(false)
    setHasSeenFinished(false)
    setActiveIndex(null)
    setVerdict(null)
    setRepeat(null)
    playReveal()
  }, [getRandomCategory])

  const handleShare = useCallback(() => {
    navigator.clipboard
      .writeText(buildShareText(gameState.guesses, gameState.currentCategory))
      .catch(err => console.error('Failed to copy results:', err))
  }, [gameState.guesses, gameState.currentCategory])

  const score = calculateScore(gameState.guesses)
  const hasGuesses = gameState.guesses.length > 0
  const inProgress = hasGuesses && !gameState.isGameOver

  const toast = verdict && gameState.guesses[verdict.index] ? { id: verdict.id, guess: gameState.guesses[verdict.index] } : null
  const title = displayTitle(gameState.currentCategory)
  const today = new Date()

  return (
    <div className="relative flex min-h-dvh w-full flex-col">
      <DottedBackground fade />
      <Header
        onOpenDaily={onOpenDaily}
        inProgress={inProgress}
        onNewCategory={startNewGame}
        onHelp={() => setHelpOpen(true)}
        wide={showResults}
      />

      <main
        className={`relative z-10 mx-auto flex w-full flex-1 flex-col pb-5 ${
          showResults ? 'max-w-[52rem] px-4 pt-4 sm:px-6 sm:pt-5' : 'max-w-[32rem] px-4 pt-5 sm:pt-7'
        }`}
      >
        <AnimatePresence mode="wait">
          {!showResults ? (
            <motion.div
              key={`game-${gameState.currentCategory}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="flex w-full flex-col gap-4"
            >
              <motion.header
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE }}
              >
                {/* The daily challenge */}
                <p className="text-[13px]">
                  <span className="font-bold">No. {challengeNumber(today)}</span>
                  <span className="text-mute">
                    {' · '}
                    <span className="hidden sm:inline">{longDate(today)}</span>
                    <span className="sm:hidden">{shortDate(today)}</span>
                  </span>
                </p>
                <h1
                  className={`mt-1.5 font-extrabold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] ${
                    gameState.currentCategory.length > 22 ? 'text-[1.75rem] sm:text-[2rem]' : 'text-[2rem] sm:text-[2.5rem]'
                  }`}
                >
                  {title}
                </h1>
                <p className="mt-1.5 text-[15px] text-mute sm:text-base">Guess as close to the target rank as possible.</p>
              </motion.header>

              <motion.div
                ref={inputScope}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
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
                    disabled={gameState.isGameOver}
                    onType={() => repeat && setRepeat(null)}
                    placeholder={hasGuesses ? 'Next guess' : 'Type a guess'}
                  />
                )}
                {repeat && <InlineError message={`${repeat} is already on the board.`} />}
              </motion.div>

              {/* Sized from the viewport height, so the whole game fits on one screen. */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(1) }}
                className="mx-auto w-[min(100%,max(12.5rem,calc(100dvh-30.5rem)))]"
              >
                <Board
                  guesses={gameState.guesses}
                  activeIndex={activeIndex}
                  onActiveChange={handleActiveChange}
                  toast={toast}
                />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: T_IN, ease: EASE, delay: stagger(2) }}
              >
                <GuessList
                  guesses={gameState.guesses}
                  score={score}
                  activeIndex={activeIndex}
                  onActiveChange={handleActiveChange}
                />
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
                category={title}
                guesses={gameState.guesses}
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
