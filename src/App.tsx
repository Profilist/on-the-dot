import { lazy, Suspense, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { LandingPage } from './pages/landing/LandingPage'
import { GamePage } from './pages/game/GamePage'
import './App.css'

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
        <GamePage />
      )}
    </div>
    </MotionConfig>
  )
}

export default App
