import { useEffect, useMemo, useRef, useState } from 'react'
import { loadGoogleMaps } from '../../lib/googleMaps'

export interface MapMarker {
  id: string | number
  name: string
  latitude: number
  longitude: number
  subtitle?: string
  color?: string
}

interface MapViewProps {
  markers: MapMarker[]
  center: [number, number]
  zoom?: number
  height?: number | string
  label?: string
  selectedId?: string | number | null
  onMarkerClick?: (marker: MapMarker) => void
  pin?: { latitude: number; longitude: number } | null
  onPinChange?: (latitude: number, longitude: number) => void
  line?: [number, number][] | null
}

const FOCUS_ZOOM = 14

type Libraries = Awaited<ReturnType<typeof loadGoogleMaps>>
type MapRuntime = { map: google.maps.Map; popup: google.maps.InfoWindow; libraries: Libraries }

function positionFor(marker: { latitude: number; longitude: number }) {
  return { lat: marker.latitude, lng: marker.longitude }
}

function popupContent(marker: MapMarker) {
  const content = document.createElement('div')
  content.style.color = 'var(--brand-charcoal)'
  const name = document.createElement('strong')
  name.textContent = marker.name
  content.append(name)
  if (marker.subtitle) {
    const subtitle = document.createElement('div')
    subtitle.textContent = marker.subtitle
    content.append(subtitle)
  }
  return content
}

function pinColor(color: string | undefined, fallback: string) {
  const token = color?.match(/^var\((--[\w-]+)\)$/)?.[1]
  if (color && !token) return color
  return getComputedStyle(document.documentElement).getPropertyValue(token ?? fallback).trim() || '#bd623f'
}

export default function MapView({
  markers, center, zoom = 11, height = 420, label = 'Map', selectedId = null,
  onMarkerClick, pin = null, onPinChange, line = null,
}: MapViewProps) {
  const container = useRef<HTMLDivElement>(null)
  const initialView = useRef({ center: { lat: center[1], lng: center[0] }, zoom })
  const callbacks = useRef({ onMarkerClick, onPinChange })
  const instances = useRef(new Map<MapMarker['id'], google.maps.marker.AdvancedMarkerElement>())
  const picker = useRef<google.maps.marker.AdvancedMarkerElement | null>(null)
  const previousSelection = useRef<MapMarker['id'] | null>(null)
  const [runtime, setRuntime] = useState<MapRuntime | null>(null)
  const [error, setError] = useState<string>()
  const picking = Boolean(onPinChange)

  useEffect(() => {
    callbacks.current = { onMarkerClick, onPinChange }
  }, [onMarkerClick, onPinChange])

  useEffect(() => {
    const element = container.current
    if (!element) return
    let active = true
    let click: google.maps.MapsEventListener | undefined
    void loadGoogleMaps().then((libraries) => {
      if (!active) return
      const map = new libraries.maps.Map(element, { ...initialView.current, mapId: libraries.mapId })
      const popup = new libraries.maps.InfoWindow()
      click = map.addListener('click', (event: google.maps.MapMouseEvent) => {
        if (event.latLng) callbacks.current.onPinChange?.(event.latLng.lat(), event.latLng.lng())
      })
      setRuntime({ map, popup, libraries })
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Google Maps could not load.')
    })
    return () => {
      active = false
      click?.remove()
    }
  }, [])

  useEffect(() => {
    if (!runtime) return
    const { map, popup, libraries } = runtime
    const pins = instances.current
    const listeners: google.maps.MapsEventListener[] = []
    const markerCleanups: (() => void)[] = []
    const bounds = new libraries.core.LatLngBounds()
    for (const place of markers) {
      const position = positionFor(place)
      const marker = new libraries.marker.AdvancedMarkerElement({ position, map, title: place.name, gmpClickable: true })
      const openMarker = () => {
        popup.setContent(popupContent(place))
        popup.open({ map, anchor: marker, shouldFocus: false })
        callbacks.current.onMarkerClick?.(place)
      }
      marker.addEventListener('gmp-click', openMarker)
      markerCleanups.push(() => marker.removeEventListener('gmp-click', openMarker))
      pins.set(place.id, marker)
      bounds.extend(position)
    }
    if (markers.length > 1) {
      map.fitBounds(bounds, 60)
      listeners.push(google.maps.event.addListenerOnce(map, 'idle', () => {
        if ((map.getZoom() ?? FOCUS_ZOOM) > FOCUS_ZOOM) map.setZoom(FOCUS_ZOOM)
      }))
    } else if (markers.length === 1) {
      map.moveCamera({ center: positionFor(markers[0]), zoom: FOCUS_ZOOM })
    }
    return () => {
      popup.close()
      listeners.forEach((listener) => listener.remove())
      markerCleanups.forEach((cleanup) => cleanup())
      pins.forEach((marker) => { marker.map = null })
      pins.clear()
    }
  }, [runtime, markers])

  useEffect(() => {
    if (!runtime) return
    const { map, popup, libraries } = runtime
    for (const place of markers) {
      const marker = instances.current.get(place.id)
      if (!marker) continue
      const selected = selectedId === place.id
      const background = pinColor(selected ? 'var(--map-selected)' : place.color, '--primary')
      marker.replaceChildren(new libraries.marker.PinElement({ background, scale: selected ? 1.25 : 1 }))
      marker.zIndex = selected ? 1 : null
      if (selected) {
        popup.setContent(popupContent(place))
        popup.open({ map, anchor: marker, shouldFocus: false })
        if (previousSelection.current !== selectedId) {
          map.panTo(positionFor(place))
          map.setZoom(Math.max(map.getZoom() ?? FOCUS_ZOOM, FOCUS_ZOOM))
        }
      }
    }
    if (selectedId === null && previousSelection.current !== null) popup.close()
    previousSelection.current = selectedId
  }, [runtime, markers, selectedId])

  useEffect(() => {
    if (!runtime || !picking) return
    runtime.map.setOptions({ draggableCursor: 'crosshair', clickableIcons: false })
    return () => runtime.map.setOptions({ draggableCursor: null, clickableIcons: true })
  }, [runtime, picking])

  useEffect(() => {
    if (!runtime) return
    const { libraries } = runtime
    const marker = new libraries.marker.AdvancedMarkerElement({
      title: 'Selected location', gmpDraggable: picking,
    })
    marker.append(new libraries.marker.PinElement({ background: pinColor(undefined, '--map-selected') }))
    picker.current = marker
    const drag = marker.addListener('dragend', (event: google.maps.MapMouseEvent) => {
      if (event.latLng) callbacks.current.onPinChange?.(event.latLng.lat(), event.latLng.lng())
    })
    return () => {
      drag.remove()
      marker.map = null
      picker.current = null
    }
  }, [runtime, picking])

  useEffect(() => {
    if (!runtime || !picker.current) return
    const marker = picker.current
    if (!pin) {
      marker.map = null
      return
    }
    const position = positionFor(pin)
    marker.position = position
    marker.map = runtime.map
    if (!runtime.map.getBounds()?.contains(position)) runtime.map.panTo(position)
  }, [runtime, pin, picking])

  const path = useMemo(() => line?.map(([lng, lat]) => ({ lat, lng })), [line])
  useEffect(() => {
    if (!runtime || !path || path.length < 2) return
    const color = pinColor(undefined, '--terracotta-ink')
    const route = new runtime.libraries.maps.Polyline({
      map: runtime.map, path, strokeOpacity: 0, clickable: false,
      icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: color, strokeOpacity: 1, strokeWeight: 3, scale: 2 }, repeat: '14px' }],
    })
    return () => route.setMap(null)
  }, [runtime, path])

  return (
    <div className="map-view" style={{ height, position: 'relative' }} role="region" aria-label={label}>
      <div ref={container} style={{ height: '100%' }} />
      {error && <p role="alert" style={{ position: 'absolute', inset: '12px 16px auto' }}>{error}</p>}
    </div>
  )
}
