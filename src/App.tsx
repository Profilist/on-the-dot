import { lazy, Suspense, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { LandingPage } from './pages/landing/LandingPage'
import './App.css'

const DailyGame = lazy(() => import('./pages/game/GamePage').then(m => ({ default: m.GamePage })))
const ClassicGame = lazy(() => import('./pages/classic/GamePage').then(m => ({ default: m.GamePage })))

// Dev builds only: every sound on one page, at /#sounds. Production builds drop it.
const SoundBoard = import.meta.env.DEV ? lazy(() => import('./pages/dev/SoundBoard')) : null

function App() {
  const [currentPage, setCurrentPage] = useState<'landing' | 'daily' | 'classic'>('landing')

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
        <LandingPage onStartGame={() => setCurrentPage('daily')} />
      ) : (
        <Suspense fallback={<p role="status" className="p-4 text-center">Loading game…</p>}>
          {currentPage === 'daily'
            ? <DailyGame onPlayClassic={() => setCurrentPage('classic')} />
            : <ClassicGame onOpenDaily={() => setCurrentPage('daily')} />}
        </Suspense>
      )}
    </div>
    </MotionConfig>
  )
}

export default App
