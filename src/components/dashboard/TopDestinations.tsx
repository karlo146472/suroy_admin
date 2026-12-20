import { displayLocation, displayName } from '../../lib/destinationDisplay'
import { Heart, MapPin, Route } from 'lucide-react'
import type { DestinationStats } from '../../lib/dashboard'
import { StatusBadge } from '../ui'

interface TopDestinationsProps {
  destinations: DestinationStats[]
  limit?: number
}

/** Ranked by favorites, the closest popularity signal the system records. */
export default function TopDestinations({ destinations, limit = 5 }: TopDestinationsProps) {
  const top = [...destinations].sort((a, b) => b.favorites - a.favorites).slice(0, limit)

  return (
    <ol className="top-list">
      {top.map((d, index) => (
        <li key={d.id} className="top-item">
          <span className="top-item__rank">{index + 1}</span>
          <div className="top-item__body">
            <div className="top-item__head">
              <span className="top-item__name">{displayName(d.name)}</span>
              <StatusBadge tone="success">{d.category}</StatusBadge>
            </div>
            <span className="top-item__location">
              <MapPin size={14} /> {displayLocation(d.barangay)}
            </span>
            <div className="top-item__stats">
              <span title="Saved to favorites">
                <Heart size={14} /> <span aria-hidden="true">{d.favorites}</span>
                <span className="visually-hidden">{d.favorites} {d.favorites === 1 ? 'save' : 'saves'} to favorites</span>
              </span>
              <span title="Added to trips">
                <Route size={14} /> <span aria-hidden="true">{d.tripCount}</span>
                <span className="visually-hidden">added to {d.tripCount} {d.tripCount === 1 ? 'trip' : 'trips'}</span>
              </span>
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}
