import type { FeatureCollection } from 'geojson'
import {
  AttributionControl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LineLayerSpecification,
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
} from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatClock, formatRate, formatWind } from '../lib/format'
import { describeFactors, LEVELS, levelInfo, UNKNOWN } from '../lib/levels'
import { recommendedId } from '../lib/recommendation'
import { clock } from '../state/clock'
import { useStore } from '../state/store'
import { checkpointFeatures, routeFeatures, routeGeometry, truckFeatures } from './features'
import { HeatmapLayer } from './heatmapLayer'
import './worker'

const STYLE = 'https://tiles.openfreemap.org/styles/positron'
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

const levelColor: ExpressionSpecification = [
  'match',
  ['get', 'level'],
  -1,
  UNKNOWN.color,
  0,
  LEVELS[0].color,
  1,
  LEVELS[1].color,
  2,
  LEVELS[2].color,
  3,
  LEVELS[3].color,
  4,
  LEVELS[4].color,
  '#5b6773',
]
const selected: ExpressionSpecification = ['get', 'selected']

function addLayers(map: MapLibreMap, heatmap: HeatmapLayer) {
  const firstLabel = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
  map.addLayer(heatmap, firstLabel)

  map.addSource('routes', { type: 'geojson', data: EMPTY })
  const lineLayout: LineLayerSpecification['layout'] = {
    'line-join': 'round',
    'line-cap': 'round',
    'line-sort-key': ['case', selected, 1, 0],
  }
  map.addLayer({
    id: 'routes-casing',
    type: 'line',
    source: 'routes',
    layout: lineLayout,
    paint: { 'line-color': '#ffffff', 'line-width': ['case', selected, 10, 7], 'line-opacity': ['case', selected, 1, 0.6] },
  })
  map.addLayer({
    id: 'routes-line',
    type: 'line',
    source: 'routes',
    layout: lineLayout,
    paint: { 'line-color': levelColor, 'line-width': ['case', selected, 6, 4], 'line-opacity': ['case', selected, 1, 0.45] },
  })

  map.addSource('checkpoints', { type: 'geojson', data: EMPTY })
  map.addLayer({
    id: 'checkpoints',
    type: 'circle',
    source: 'checkpoints',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 7, 4.5, 11, 7],
      'circle-color': levelColor,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4, 1, 8, 1.5],
    },
  })
  map.addLayer({
    id: 'checkpoint-hover',
    type: 'circle',
    source: 'checkpoints',
    filter: ['==', ['get', 'index'], -1],
    paint: { 'circle-radius': 11, 'circle-opacity': 0, 'circle-stroke-color': '#1c2733', 'circle-stroke-width': 2.5 },
  })

  map.addSource('trucks', { type: 'geojson', data: EMPTY })
  map.addLayer({
    id: 'trucks-halo',
    type: 'circle',
    source: 'trucks',
    filter: selected,
    paint: { 'circle-radius': 17, 'circle-color': '#1c2733', 'circle-opacity': 0.14 },
  })
  map.addLayer({
    id: 'trucks',
    type: 'circle',
    source: 'trucks',
    layout: { 'circle-sort-key': ['case', selected, 1, 0] },
    paint: {
      'circle-radius': ['case', selected, 11, 8.5],
      'circle-color': ['case', ['get', 'recommended'], '#0b6e4f', selected, '#1c2733', '#5b6773'],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': ['case', selected, 3, 2],
    },
  })
  map.addLayer({
    id: 'trucks-label',
    type: 'symbol',
    source: 'trucks',
    layout: {
      'text-field': ['get', 'routeId'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 11,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': '#ffffff' },
  })
}

function setData(map: MapLibreMap, source: string, data: FeatureCollection) {
  ;(map.getSource(source) as GeoJSONSource | undefined)?.setData(data)
}

function popupContent(lines: string[]) {
  const root = document.createElement('div')
  lines.forEach((text, i) => {
    const line = document.createElement(i === 0 ? 'strong' : 'div')
    line.textContent = text
    line.className = i === 0 ? 'block text-sm font-bold' : 'mt-0.5 text-xs text-muted'
    root.append(line)
  })
  return root
}

export function MapView() {
  const container = useRef<HTMLDivElement>(null)
  const [heatmapLayer] = useState(() => new HeatmapLayer())
  const [map, setMap] = useState<MapLibreMap | null>(null)

  const routes = useStore((s) => s.routes)
  const assessment = useStore((s) => s.assessment)
  const heatmap = useStore((s) => s.heatmap)
  const layer = useStore((s) => s.layer)
  const selectedId = useStore((s) => s.selectedRouteId)
  const hovered = useStore((s) => s.hoveredCheckpoint)
  const recommended = useStore((s) => recommendedId(s.assessment))
  const select = useStore((s) => s.select)

  const geometries = useMemo(() => routes?.routes.map(routeGeometry) ?? [], [routes])

  useEffect(() => {
    const m = new MapLibreMap({
      container: container.current!,
      style: STYLE,
      center: [-97, 39],
      zoom: 3.4,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    m.addControl(new AttributionControl({ compact: true }), 'top-left')
    m.touchZoomRotate.disableRotation()
    m.on('load', () => {
      addLayers(m, heatmapLayer)
      setMap(m)
    })
    return () => m.remove()
  }, [heatmapLayer])

  useEffect(() => {
    if (!map) return
    const onRouteClick = (e: { features?: { properties: Record<string, unknown> }[] }) => {
      const id = e.features?.[0]?.properties.routeId
      if (typeof id === 'string') select(id)
    }
    const pointer = () => (map.getCanvas().style.cursor = 'pointer')
    const reset = () => (map.getCanvas().style.cursor = '')
    map.on('click', 'routes-line', onRouteClick)
    for (const id of ['routes-line', 'checkpoints']) {
      map.on('mouseenter', id, pointer)
      map.on('mouseleave', id, reset)
    }
    return () => {
      map.off('click', 'routes-line', onRouteClick)
      for (const id of ['routes-line', 'checkpoints']) {
        map.off('mouseenter', id, pointer)
        map.off('mouseleave', id, reset)
      }
    }
  }, [map, select])

  useEffect(() => {
    if (!map) return
    const onClick = (e: { features?: { properties: Record<string, unknown> }[]; lngLat: { lng: number; lat: number } }) => {
      const index = Number(e.features?.[0]?.properties.index)
      const c = useStore.getState().assessment?.routes.find((r) => r.id === useStore.getState().selectedRouteId)
        ?.checkpoints[index]
      if (!c) return
      const level = levelInfo(c.level)
      const weather =
        c.wind_mph === null
          ? 'No forecast for this time'
          : `Wind ${formatWind(c.wind_mph)} mph${c.gust_mph === null ? '' : ` (gusts ${formatWind(c.gust_mph)})`}, rain ${formatRate(c.rain_in_hr ?? 0)}, snow ${formatRate(c.snow_in_hr ?? 0)} in/hr`
      const why = c.level ? describeFactors(c.factors) : ''
      new Popup({ closeButton: false, maxWidth: '260px' })
        .setLngLat([c.lon, c.lat])
        .setDOMContent(
          popupContent([`Mile ${Math.round(c.mile)}: ${level.name}`, `Truck passes ${formatClock(c.eta_utc, c.tz)}`, weather, why].filter(Boolean)),
        )
        .addTo(map)
    }
    map.on('click', 'checkpoints', onClick)
    return () => {
      map.off('click', 'checkpoints', onClick)
    }
  }, [map])

  useEffect(() => {
    if (map) setData(map, 'routes', routeFeatures(geometries, assessment, selectedId))
  }, [map, geometries, assessment, selectedId])

  useEffect(() => {
    if (!map || geometries.length === 0) return
    const bounds = new LngLatBounds()
    geometries.forEach((g) => g.line.forEach((p) => bounds.extend(p)))
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    map.fitBounds(bounds, { padding: { top: 60, left: 50, right: 50, bottom: 220 }, duration: reduce ? 0 : 700 })
  }, [map, geometries])

  useEffect(() => {
    if (map) setData(map, 'checkpoints', checkpointFeatures(assessment, selectedId))
  }, [map, assessment, selectedId])

  useEffect(() => {
    if (!map) return
    const index = hovered && hovered.routeId === selectedId ? hovered.index : -1
    map.setFilter('checkpoint-hover', ['==', ['get', 'index'], index])
  }, [map, hovered, selectedId])

  useEffect(() => {
    heatmapLayer.setData(heatmap, layer)
  }, [heatmapLayer, heatmap, layer])

  useEffect(() => {
    if (!map) return
    const update = (hour: number) => {
      heatmapLayer.setHour(hour)
      setData(map, 'trucks', geometries.length ? truckFeatures(geometries, hour, selectedId, recommended) : EMPTY)
    }
    update(clock.get())
    return clock.subscribe(update)
  }, [heatmapLayer, map, geometries, selectedId, recommended])

  return (
    <div className="absolute inset-0" role="region" aria-label="Map of routes and weather">
      <div ref={container} className="h-full w-full" />
    </div>
  )
}
