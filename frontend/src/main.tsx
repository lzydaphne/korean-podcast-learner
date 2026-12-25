import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { sendPending } from './lib/haruAccount'
import { startStarSync } from './lib/starSync'

startStarSync()
void sendPending()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
