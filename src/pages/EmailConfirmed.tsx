import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { CircleAlert, CircleCheck } from 'lucide-react'
import logo from '../assets/suroy-logo.png'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { linkProblem } from '../lib/authLink'

/**
 * The page travelers land on after tapping the link in the SUROY sign-up email. It is public (no administrator
 * sign-in) and only tells them what to do next in the app.
 */
export default function EmailConfirmed() {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const token = params.get('type') === 'signup' ? params.get('access_token') : null
  const [status, setStatus] = useState<'checking' | 'confirmed' | 'unknown'>(token ? 'checking' : 'unknown')
  const problem = linkProblem(window.location.hash) || linkProblem(window.location.search)
  useDocumentTitle(status === 'confirmed' ? 'Email confirmed · SUROY' : 'Email confirmation · SUROY')

  useEffect(() => {
    if (problem || !token) return
    // Verify the traveler without replacing the administrator's session.
    let cancelled = false
    supabase.auth.getUser(token).then(({ data, error }) => {
      if (!cancelled) setStatus(!error && data.user?.email_confirmed_at ? 'confirmed' : 'unknown')
    }).catch(() => {
      if (!cancelled) setStatus('unknown')
    })
    return () => { cancelled = true }
  }, [problem, token])

  return (
    <main className="login login--center">
      <section className="login__panel">
        <div className="login__card login__card--status">
          <img className="login__logo" src={logo} alt="" aria-hidden="true" />
          {problem ? (
            <>
              <CircleAlert size={40} aria-hidden="true" />
              <h1 className="login__title">Link not valid</h1>
              <p className="login__subtitle">{problem}</p>
              <p>
                Open the SUROY app and try signing in. If it says your email is not confirmed, register again to get a
                new link.
              </p>
            </>
          ) : status === 'confirmed' ? (
            <>
              <CircleCheck size={40} aria-hidden="true" />
              <h1 className="login__title">Email confirmed</h1>
              <p className="login__subtitle">Your SUROY account is ready.</p>
              <p>Open the SUROY app and sign in with your email and password.</p>
            </>
          ) : (
            <div role="status">
              <h1 className="login__title">Email confirmation</h1>
              <p>{status === 'checking' ? 'Checking your link…' : 'We could not verify your email here. Open the link in your sign-up email or try signing in to SUROY.'}</p>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
