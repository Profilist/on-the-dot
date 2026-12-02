import { useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { LandingPage } from './pages/landing/LandingPage'
import { GamePage } from './pages/game/GamePage'
import './App.css'

function App() {
  const [currentPage, setCurrentPage] = useState<'landing' | 'game'>('landing')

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
