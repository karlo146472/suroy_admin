import type { Session, User } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import { isPasswordResetPage } from '../lib/authLink'
import { supabase } from '../lib/supabase'

// The signed-in administrator, kept in sync with the Supabase Auth session. This only drives what the
// interface shows; row-level security in the database enforces catalog permissions, so even a
// tampered browser cannot read or change admin data without an administrator's session.

export interface AdminUser {
  id: string
  name: string
  email: string
  role: 'Admin'
  photoVersion: string | null
}

type SessionState = { status: 'loading' } | { status: 'signedOut' } | { status: 'admin'; admin: AdminUser }

let state: SessionState = { status: 'loading' }
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getState = () => state

function setState(next: SessionState) {
  state = next
  listeners.forEach((listener) => listener())
}

/** Build the admin session from the user returned by Supabase Auth. */
export function adminFromAuthUser(user: User): AdminUser | null {
  if (user.app_metadata.suroy_role !== 'admin') return null

  const email = user.email ?? ''
  const fullName: unknown = user.user_metadata.full_name
  const name = (typeof fullName === 'string' && fullName.trim()) || email || 'Admin'
  const photoVersion: unknown = user.user_metadata.profile_photo_updated_at
  return { id: user.id, name, email, role: 'Admin', photoVersion: typeof photoVersion === 'string' ? photoVersion : null }
}

// Ignore verification results from sessions that have already been replaced or ended.
let latestSync = 0

export function startSession(admin: AdminUser) {
  latestSync += 1
  setState({ status: 'admin', admin })
}

/** After the administrator renames themselves, so the header shows the new name without a reload. */
export function updateAdminName(name: string) {
  if (state.status === 'admin') setState({ status: 'admin', admin: { ...state.admin, name } })
}
export function endSession() {
  latestSync += 1
  setState({ status: 'signedOut' })
}

async function syncFromSession(session: Session | null, thisSync: number) {
  if (thisSync !== latestSync) return
  if (!session) {
    setState({ status: 'signedOut' })
    return
  }

  try {
    const { data, error } = await supabase.auth.getUser(session.access_token)
    if (thisSync !== latestSync) return
    if (error) throw error
    const admin = data.user ? adminFromAuthUser(data.user) : null
    if (admin) {
      setState({ status: 'admin', admin })
    } else {
      // Signed in, but not as an administrator (for example a traveler account): do not keep that session here.
      setState({ status: 'signedOut' })
      await supabase.auth.signOut({ scope: 'local' })
    }
  } catch {
    // Could not check the role (offline, for example). Stay out of the dashboard, but keep the session so a
    // reload can try again.
    if (thisSync === latestSync) setState({ status: 'signedOut' })
  }
}

// Runs once. It also fires right away with any saved session, which is how a page reload keeps you signed in.
supabase.auth.onAuthStateChange((_event, session) => {
  // A traveler choosing a new password arrives with a temporary session that belongs to a traveler, not an
  // administrator. This code would sign it out at once, and the password could not be changed. That page ends
  // the session itself when it is done.
  if (isPasswordResetPage(window.location.pathname)) return
  // Deferred because Supabase calls must not run inside this callback itself.
  const thisSync = ++latestSync
  setTimeout(() => void syncFromSession(session, thisSync), 0)
})

/** The signed-in administrator (null when signed out) and whether the saved session is still being checked. */
export function useCurrentAdmin(): { admin: AdminUser | null; isLoading: boolean } {
  const current = useSyncExternalStore(subscribe, getState)
  return {
    admin: current.status === 'admin' ? current.admin : null,
    isLoading: current.status === 'loading',
  }
}
