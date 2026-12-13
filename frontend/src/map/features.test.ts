import { describe, expect, it } from 'vitest'
import type { AssessmentMsg, Checkpoint, Route } from '../api/types'
import { cumulative, type LonLat } from '../lib/geo'
import { checkpointFeatures, type RouteGeometry, routeFeatures, truckFeatures } from './features'

const line: LonLat[] = [
  [-100, 40],
  [-99, 40],
  [-98, 40],
]
const cum = cumulative(line)
const totalM = cum.at(-1)!
const miles = totalM / 1609.344

const route: Route = {
  id: 'A',
  label: 'Route A',
  roads: ['I-80'],
  distance_mi: miles,
  duration_s: 7200,
  arrival_utc: '2026-12-14T02:00:00Z',
  polyline: '',
  timeline: [
    [0, 0],
    [totalM, 7200],
  ],
}
const geometries: RouteGeometry[] = [{ route, line, cum }]

function checkpoint(from: number, to: number, level: Checkpoint['level']): Checkpoint {
  return {
    mile: (from + to) / 2,
    lat: 40,
    lon: -99,
    eta_utc: '2026-12-14T01:00:00Z',
    tz: 'America/Chicago',
    wind_mph: level === null ? null : 30,
    gust_mph: null,
    rain_in_hr: level === null ? null : 0,
    snow_in_hr: level === null ? null : 0,
    level,
    factors: [],
    stretch_mi: [from, to],
  }
}

const assessment = {
  type: 'assessment',
  routes: [{ id: 'A', checkpoints: [checkpoint(0, miles / 2, 2), checkpoint(miles / 2, miles, null)] }],
  recommendation: { route_id: 'A' },
} as unknown as AssessmentMsg

describe('routeFeatures', () => {
  it('draws the whole route as pending until the forecast arrives', () => {
    const { features } = routeFeatures(geometries, null, 'A')
    expect(features).toHaveLength(1)
    expect(features[0].properties).toMatchObject({ routeId: 'A', selected: true, level: -2 })
    expect(features[0].geometry.coordinates).toEqual(line)
  })

  it('splits the route into one stretch per checkpoint, coloured by its level', () => {
    const { features } = routeFeatures(geometries, assessment, null)
    expect(features.map((f) => f.properties.level)).toEqual([2, -1])
    expect(features[0].properties).toMatchObject({ selected: false })
    expect(features[0].geometry.coordinates[0]).toEqual(line[0])
    expect(features[1].geometry.coordinates.at(-1)).toEqual(line[2])
  })
})

describe('checkpointFeatures', () => {
  it('lists the selected route checkpoints with their index', () => {
    const { features } = checkpointFeatures(assessment, 'A')
    expect(features.map((f) => f.properties)).toEqual([
      { index: 0, level: 2 },
      { index: 1, level: -1 },
    ])
    expect(checkpointFeatures(assessment, 'B').features).toHaveLength(0)
  })
})

describe('truckFeatures', () => {
  const at = (hour: number) => truckFeatures(geometries, hour, 'A').features[0].geometry.coordinates

  it('starts at the origin', () => {
    expect(at(0)).toEqual(line[0])
  })

  it('moves along the route with the clock', () => {
    const [lon, lat] = at(1)
    expect(lon).toBeCloseTo(-99, 1)
    expect(lat).toBeCloseTo(40, 6)
  })

  it('waits at the destination after arriving', () => {
    expect(at(30)).toEqual(line[2])
  })
})

describe('truck colours', () => {
  it('marks the selected and the recommended truck', () => {
    const [truck] = truckFeatures(geometries, 0, 'A', 'A').features
    expect(truck.properties).toEqual({ routeId: 'A', selected: true, recommended: true })
    expect(truckFeatures(geometries, 0, 'B', null).features[0].properties).toEqual({
      routeId: 'A',
      selected: false,
      recommended: false,
    })
  })
})
