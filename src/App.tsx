import { lazy, Suspense, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { LandingPage } from './pages/landing/LandingPage'
import './App.css'

const dailyApi = import.meta.env.VITE_DAILY_API
const dailyEnabled = import.meta.env.DEV || dailyApi === 'live' || dailyApi === 'mock'
const GamePage = lazy(async () => {
  const game = dailyEnabled ? await import('./pages/game/GamePage') : await import('./pages/classic/GamePage')
  return { default: game.GamePage }
})

// Dev builds only: every sound on one page, at /#sounds. Production builds drop it.
const SoundBoard = import.meta.env.DEV ? lazy(() => import('./pages/dev/SoundBoard')) : null

function App() {
  const [currentPage, setCurrentPage] = useState<'landing' | 'game'>('landing')

  if (SoundBoard && window.location.hash === '#sounds') {
    return (
      <Suspense fallback={null}>
        <SoundBoard />
      </Suspense>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="app">
      {currentPage === 'landing' ? (
        <LandingPage onStartGame={() => setCurrentPage('game')} />
      ) : (
        <Suspense fallback={<p role="status" className="p-4 text-center">Loading game…</p>}>
          <GamePage />
        </Suspense>
      )}
    </div>
    </MotionConfig>
  )
}

export default App
