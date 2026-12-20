export function destinationSearchKey(text: string) {
  return text.toLowerCase().replace(/['’‘`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

// Presentation only. Keep the original values for forms, imports and writes.
export function displayName(name: string) {
  if (name !== name.toLowerCase()) return name
  return name.replace(/(^|[\s-])\p{L}/gu, part => part.toUpperCase())
}

export function displayLocation(address: string) {
  const place = address.trim().replace(/,+$/, '')
  return /\b(?:santo|sto\.?)\s*tomas\b/i.test(place) ? place : [place, 'Santo Tomas'].filter(Boolean).join(', ')
}

export function displayHours(hours: string) {
  return hours.replace(/\b(\d{1,2}(?::\d{2})?)\s*([ap]m)\b/gi,
    (_, time, period) => `${time} ${period.toUpperCase()}`)
    .replace(/([AP]M)\s*[-–—]\s*(?=\d)/g, '$1 – ')
}

type Place = { id: number; name: string; latitude: number; longitude: number }

// Only flag similar names within roughly 100 m. Nearby businesses may be distinct.
export function possibleDuplicates(places: Place[]) {
  const matches = new Set<number>()
  const names = places.map(p => destinationSearchKey(p.name))
  places.forEach((a, i) => {
    if (!a.latitude || !a.longitude || !names[i]) return
    for (let j = 0; j < i; j++) {
      const b = places[j]
      if (Math.hypot(a.latitude - b.latitude, a.longitude - b.longitude) > 0.0009) continue
      const [short, long] = names[i].length < names[j].length ? [names[i], names[j]] : [names[j], names[i]]
      if (short === long || (short.includes(' ') && (' ' + long + ' ').includes(' ' + short + ' '))) {
        matches.add(a.id)
        matches.add(b.id)
      }
    }
  })
  return matches
}
