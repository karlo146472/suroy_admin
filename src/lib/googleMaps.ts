/// <reference types="google.maps" />

let loading: Promise<void> | undefined

type GoogleMapsWindow = Window & {
  suroyInitGoogleMaps?: () => void
}

export async function loadGoogleMaps() {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
    || (import.meta.env.DEV ? import.meta.env.VITE_GOOGLE_MAPS_DEMO_KEY?.trim() : '')
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim()
    || (import.meta.env.DEV ? 'DEMO_MAP_ID' : '')
  if (!key || !mapId) throw new Error('Set the Google Maps API key and map ID to load the map.')

  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const browser = window as GoogleMapsWindow
      const script = document.createElement('script')
      const url = new URL('https://maps.googleapis.com/maps/api/js')
      url.search = new URLSearchParams({ key, loading: 'async', callback: 'suroyInitGoogleMaps', region: 'PH' }).toString()
      browser.suroyInitGoogleMaps = () => {
        delete browser.suroyInitGoogleMaps
        resolve()
      }
      script.onerror = () => {
        delete browser.suroyInitGoogleMaps
        script.remove()
        reject(new Error('Google Maps could not load. Check your connection and reload.'))
      }
      script.async = true
      script.src = url.toString()
      document.head.append(script)
    }).catch((error: unknown) => {
      loading = undefined
      throw error
    })
  }

  await loading
  const [maps, marker, core] = await Promise.all([
    google.maps.importLibrary('maps'),
    google.maps.importLibrary('marker'),
    google.maps.importLibrary('core'),
  ]) as [google.maps.MapsLibrary, google.maps.MarkerLibrary, google.maps.CoreLibrary]
  return { maps, marker, core, mapId }
}

