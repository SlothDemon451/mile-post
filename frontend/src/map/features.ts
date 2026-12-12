import type { FeatureCollection, LineString, Point } from 'geojson'
import type { AssessmentMsg, Route } from '../api/types'
import { cumulative, decodePolyline, distanceAtSeconds, type LonLat, pointAt, sliceLine } from '../lib/geo'

export type RouteGeometry = { route: Route; line: LonLat[]; cum: number[] }

type RouteProps = { routeId: string; selected: boolean; recommended: boolean; level: number }
type CheckpointProps = { index: number; level: number }
type TruckProps = { routeId: string; selected: boolean }

export function routeGeometry(route: Route): RouteGeometry {
  const line = decodePolyline(route.polyline)
  return { route, line, cum: cumulative(line) }
}

const PENDING = -2
const UNKNOWN = -1

/** One line per checkpoint stretch, so each stretch can take its own risk colour. */
export function routeFeatures(
  geometries: RouteGeometry[],
  assessment: AssessmentMsg | null,
  selected: string | null,
): FeatureCollection<LineString, RouteProps> {
  const recommended = assessment?.recommendation.route_id
  return {
    type: 'FeatureCollection',
    features: geometries.flatMap(({ route, line, cum }) => {
      const props = { routeId: route.id, selected: route.id === selected, recommended: route.id === recommended }
      const checkpoints = assessment?.routes.find((r) => r.id === route.id)?.checkpoints
      if (!checkpoints) {
        return [{ type: 'Feature' as const, properties: { ...props, level: PENDING }, geometry: { type: 'LineString' as const, coordinates: line } }]
      }
      const scale = cum.at(-1)! / route.distance_mi
      return checkpoints.map((c) => ({
        type: 'Feature' as const,
        properties: { ...props, level: c.level ?? UNKNOWN },
        geometry: {
          type: 'LineString' as const,
          coordinates: sliceLine(line, cum, c.stretch_mi[0] * scale, c.stretch_mi[1] * scale),
        },
      }))
    }),
  }
}

export function checkpointFeatures(
  assessment: AssessmentMsg | null,
  routeId: string | null,
): FeatureCollection<Point, CheckpointProps> {
  const route = assessment?.routes.find((r) => r.id === routeId)
  return {
    type: 'FeatureCollection',
    features: (route?.checkpoints ?? []).map((c, index) => ({
      type: 'Feature',
      id: index,
      properties: { index, level: c.level ?? UNKNOWN },
      geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
    })),
  }
}

/** Where each truck is `hour` hours after departure; trucks wait at the destination after arrival. */
export function truckFeatures(
  geometries: RouteGeometry[],
  hour: number,
  selected: string | null,
): FeatureCollection<Point, TruckProps> {
  return {
    type: 'FeatureCollection',
    features: geometries.map(({ route, line, cum }) => {
      const totalM = route.timeline.at(-1)?.[0] || 1
      const fraction = distanceAtSeconds(route.timeline, hour * 3600) / totalM
      return {
        type: 'Feature',
        properties: { routeId: route.id, selected: route.id === selected },
        geometry: { type: 'Point', coordinates: pointAt(line, cum, fraction * cum.at(-1)!) },
      }
    }),
  }
}
