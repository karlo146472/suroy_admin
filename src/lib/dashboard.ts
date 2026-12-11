import { fetchActivityLog, type LogEntry } from './activityLog'
import { fetchDestinations } from './destinations'
import { fetchAdminMetrics, fetchCatalogCounts, type TableCounts } from './stats'

export interface DestinationStats {
  id: number
  name: string
  category: string
  barangay: string
  latitude: number
  longitude: number
  /** Times saved to a user's favorites. */
  favorites: number
  /** Times added to a trip itinerary. */
  tripCount: number
}

export interface DashboardData {
  counts: TableCounts
  destinations: DestinationStats[]
  /** The newest log entries, or null when the activity log could not be read (for example it is not set up yet). */
  activity: LogEntry[] | null
}

export async function fetchDashboard(): Promise<DashboardData> {
  const [counts, destinations, metrics, activity] = await Promise.all([
    fetchCatalogCounts(),
    fetchDestinations(),
    fetchAdminMetrics(),
    fetchActivityLog(6).catch(() => null),
  ])

  return {
    counts: { ...counts, users: metrics?.users ?? null },
    destinations: destinations.map((destination) => ({
      id: destination.id,
      name: destination.name,
      category: destination.category,
      barangay: destination.barangay,
      latitude: destination.latitude,
      longitude: destination.longitude,
      favorites: metrics?.favorites[destination.id] ?? 0,
      tripCount: metrics?.trips[destination.id] ?? 0,
    })),
    activity,
  }
}
