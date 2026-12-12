import { describe, expect, it } from 'vitest'
import { cumulative, decodePolyline, distanceAtSeconds, pointAt, sliceLine } from './geo'

describe('decodePolyline', () => {
  it('decodes the reference example into [lon, lat] pairs', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ])
  })
})

const line: [number, number][] = [
  [-100, 40],
  [-99, 40],
  [-98, 40],
]

describe('line helpers', () => {
  it('measures cumulative distance', () => {
    const cum = cumulative(line)
    expect(cum[0]).toBe(0)
    expect(cum[2]).toBeCloseTo(2 * cum[1], 6)
  })

  it('finds a point part way along', () => {
    const cum = cumulative(line)
    const [lon, lat] = pointAt(line, cum, cum[2] * 0.75)
    expect(lon).toBeCloseTo(-98.5, 6)
    expect(lat).toBeCloseTo(40, 6)
  })

  it('slices that join back into the whole line', () => {
    const cum = cumulative(line)
    const total = cum[2]
    const parts = [0, 0.3, 0.5, 1].map((f) => f * total)
    const slices = parts.slice(0, -1).map((from, i) => sliceLine(line, cum, from, parts[i + 1]))
    expect(slices[0][0]).toEqual(line[0])
    expect(slices.at(-1)!.at(-1)).toEqual(line[2])
    for (let i = 1; i < slices.length; i++) {
      expect(slices[i][0][0]).toBeCloseTo(slices[i - 1].at(-1)![0], 9)
    }
    expect(slices[1]).toContainEqual([-99, 40])
  })
})

describe('distanceAtSeconds', () => {
  const timeline: [number, number][] = [
    [0, 0],
    [1000, 100],
    [3000, 400],
  ]

  it('inverts the timeline', () => {
    expect(distanceAtSeconds(timeline, 50)).toBe(500)
    expect(distanceAtSeconds(timeline, 250)).toBe(2000)
  })

  it('stops at both ends', () => {
    expect(distanceAtSeconds(timeline, -10)).toBe(0)
    expect(distanceAtSeconds(timeline, 9999)).toBe(3000)
  })

  it('handles a stop where time passes without distance', () => {
    const stop: [number, number][] = [
      [0, 0],
      [1000, 100],
      [1000, 200],
      [2000, 300],
    ]
    expect(distanceAtSeconds(stop, 150)).toBe(1000)
    expect(distanceAtSeconds(stop, 250)).toBe(1500)
  })
})
