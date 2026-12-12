export type LonLat = [number, number]

const EARTH_RADIUS_M = 6_371_008.8
const RAD = Math.PI / 180

/** Google encoded polyline (precision 5) to [lon, lat] pairs. */
export function decodePolyline(encoded: string): LonLat[] {
  const points: LonLat[] = []
  let index = 0
  let lat = 0
  let lon = 0
  const next = () => {
    let result = 0
    let shift = 0
    let byte: number
    do {
      byte = encoded.charCodeAt(index++) - 63
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)
    return result & 1 ? ~(result >> 1) : result >> 1
  }
  while (index < encoded.length) {
    lat += next()
    lon += next()
    points.push([lon / 1e5, lat / 1e5])
  }
  return points
}

export function haversine([lon1, lat1]: LonLat, [lon2, lat2]: LonLat) {
  const h =
    Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

export function cumulative(line: LonLat[]) {
  const cum = [0]
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversine(line[i - 1], line[i]))
  return cum
}

/** Index of the last vertex at or before `distance`. */
function segmentAt(cum: number[], distance: number) {
  let lo = 0
  let hi = cum.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= distance) lo = mid
    else hi = mid
  }
  return lo
}

export function pointAt(line: LonLat[], cum: number[], distance: number): LonLat {
  const d = Math.min(Math.max(distance, 0), cum.at(-1)!)
  const i = Math.min(segmentAt(cum, d), line.length - 2)
  const span = cum[i + 1] - cum[i]
  const f = span ? (d - cum[i]) / span : 0
  return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f]
}

/** The part of `line` between two distances, with interpolated end points. */
export function sliceLine(line: LonLat[], cum: number[], from: number, to: number): LonLat[] {
  const start = pointAt(line, cum, from)
  const end = pointAt(line, cum, to)
  const inner = line.filter((_, i) => cum[i] > from && cum[i] < to)
  return [start, ...inner, end]
}

/** Distance reached after `seconds` of driving, from a [[metres, seconds], ...] timeline. */
export function distanceAtSeconds(timeline: [number, number][], seconds: number) {
  if (seconds <= timeline[0][1]) return timeline[0][0]
  for (let i = 1; i < timeline.length; i++) {
    const [d1, s1] = timeline[i]
    if (seconds <= s1) {
      const [d0, s0] = timeline[i - 1]
      return s1 === s0 ? d1 : d0 + ((d1 - d0) * (seconds - s0)) / (s1 - s0)
    }
  }
  return timeline.at(-1)![0]
}
