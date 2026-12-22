import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import { registerSW } from 'virtual:pwa-register'
import './index.css'

const updateServiceWorker = registerSW({
  onNeedRefresh() {
    if (window.confirm('Une nouvelle version de FitTrack est disponible. Voulez-vous la charger maintenant ?')) {
      updateServiceWorker(true)
    }
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
