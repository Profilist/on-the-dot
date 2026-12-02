import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Analytics } from "@vercel/analytics/react"
import { installAudioUnlock } from "./lib/sfx"

// Browsers only allow sound after a tap or key press: switch it on at the first one.
installAudioUnlock()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Analytics />
    <App />
  </StrictMode>,
)
