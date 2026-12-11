import { supabase } from './supabase'

export const USER_ROLES = ['Traveler', 'Admin'] as const
export type UserRole = (typeof USER_ROLES)[number]

export interface UserRecord {
  id: string
  name: string
  email: string
  role: UserRole
  /** The day the account was created, as YYYY-MM-DD in local time. */
  registeredAt: string
  /** Rows in trips for this user. */
  tripsCount: number
  /** Rows in favorites for this user. */
  favoritesCount: number
}

interface AdminUserRow {
  user_id: string
  full_name: string | null
  email: string | null
  role: 'admin' | 'traveler'
  created_at: string
  trips_count: number
  favorites_count: number
}

export async function fetchUsers(): Promise<UserRecord[]> {
  const { data, error } = await supabase.rpc('suroy_admin_users')
  if (error?.code === 'PGRST202') throw new Error('Run the Admin dashboard migration in Supabase to enable the user list.')
  if (error) throw error

  return (data as AdminUserRow[]).map((row) => ({
    id: row.user_id,
    name: row.full_name || row.email || 'Suroy user',
    email: row.email ?? '',
    role: row.role === 'admin' ? 'Admin' : 'Traveler',
    registeredAt: new Date(row.created_at).toLocaleDateString('en-CA'),
    tripsCount: Number(row.trips_count),
    favoritesCount: Number(row.favorites_count),
  }))
}
