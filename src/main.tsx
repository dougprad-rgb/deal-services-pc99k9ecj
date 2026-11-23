/* Main entry point for the application - renders the root React component */
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './main.css'
import { aplicarTamanho, lerTamanho } from './lib/tamanhoTexto'

// Register Service Worker for PWA & offline support
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Falha no registro do Service Worker:', err)
    })
  })
}

// Tamanho do texto escolhido pela pessoa (antes de desenhar, para não piscar).
aplicarTamanho(lerTamanho())

createRoot(document.getElementById('root')!).render(<App />)
