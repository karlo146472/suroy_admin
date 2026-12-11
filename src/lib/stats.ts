import { supabase } from './supabase'

type CountedTable =
  | 'destinations'
  | 'transportation_options'
  | 'categories'

/** How many rows a table has. Only the count is requested, not the rows. */
async function countRows(table: CountedTable): Promise<number> {
  const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true })
  if (error) throw error
  return count ?? 0
}

export interface TableCounts {
  destinations: number
  routes: number
  users: number | null
  categories: number
}

export async function fetchCatalogCounts(): Promise<Omit<TableCounts, 'users'>> {
  const [destinations, routes, categories] = await Promise.all([
    countRows('destinations'),
    countRows('transportation_options'),
    countRows('categories'),
  ])
  return { destinations, routes, categories }
}

interface AdminMetrics {
  users: number
  favorites: Record<number, number>
  trips: Record<number, number>
}

export async function fetchAdminMetrics(): Promise<AdminMetrics | null> {
  const { data, error } = await supabase.rpc('suroy_admin_metrics')
  if (error) return null
  return data as AdminMetrics
}

export async function fetchTableCounts(): Promise<TableCounts> {
  const [counts, metrics] = await Promise.all([fetchCatalogCounts(), fetchAdminMetrics()])
  return { ...counts, users: metrics?.users ?? null }
}
