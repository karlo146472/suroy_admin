import { supabase } from './supabase'

/** Changes the signed-in administrator's own display name through Supabase Auth. */
export async function updateOwnName(name: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { full_name: name.trim() } })
  if (error) throw error
}

export type PasswordChangeResult = { ok: true } | { ok: false; reason: 'wrong-password' | 'failed'; message: string }

/** Checks the current password by signing in again, then sets the new one. */
export async function changeOwnPassword(email: string, currentPassword: string, newPassword: string): Promise<PasswordChangeResult> {
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
  if (signInError) {
    if (signInError.message.toLowerCase().includes('invalid login credentials')) {
      return { ok: false, reason: 'wrong-password', message: 'The current password is incorrect.' }
    }
    return { ok: false, reason: 'failed', message: 'Could not check your current password. Please try again.' }
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) return { ok: false, reason: 'failed', message: error.message }
  return { ok: true }
}
