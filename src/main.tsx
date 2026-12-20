import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

const root = createRoot(document.getElementById('root')!)

function showStartupMessage(title: string, message: string) {
  root.render(
    <main className="state-box">
      <h1>{title}</h1>
      <p className="state-box__text">{message}</p>
    </main>,
  )
}

if (!import.meta.env.VITE_SUPABASE_URL?.trim() || !import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()) {
  showStartupMessage(
    'Supabase setup required',
    'Copy .env.example to .env.local, set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then restart npm run dev.',
  )
} else {
  // Import the app after checking the configuration because its modules initialize Supabase.
  import('./App.tsx').then(({ default: App }) => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  }).catch((error: unknown) => {
    console.error('SUROY Admin startup failed', error)
    showStartupMessage('SUROY Admin could not start', 'Check the Supabase settings and the browser console, then reload.')
  })
}
