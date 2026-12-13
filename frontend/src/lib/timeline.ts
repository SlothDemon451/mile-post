import { MAX_HOUR } from '../state/clock'

const HOUR_MS = 3_600_000
/** Arrivals closer than this share one cluster of flags so their letters never overlap. */
const FLAG_GAP_HOURS = 2

export type Tick = { hour: number; day: boolean; label?: string }

/** Ticks at every third hour on the origin clock across the slider's 48 hours. */
export function timelineTicks(departureUtc: string, timeZone: string): Tick[] {
  const departure = Date.parse(departureUtc)
  const hourOf = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' })
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' })
  const ticks: Tick[] = []
  for (let t = Math.ceil(departure / HOUR_MS) * HOUR_MS; t < departure + MAX_HOUR * HOUR_MS; t += HOUR_MS) {
    const clockHour = Number(hourOf.format(t)) % 24
    if (clockHour % 3) continue
    const tick: Tick = { hour: (t - departure) / HOUR_MS, day: clockHour === 0 }
    if (clockHour % 6 === 0) {
      tick.label = clockHour === 0 ? weekday.format(t) : `${clockHour % 12 || 12} ${clockHour < 12 ? 'AM' : 'PM'}`
    }
    ticks.push(tick)
  }
  return ticks
}

export type Flag = { id: string; hour: number; at: number; slot: number }

/** Where each route's arrival flag sits: `at` is the hour its cluster starts, `slot` its place in that cluster. */
export function arrivalFlags(routes: { id: string; duration_s: number }[]): Flag[] {
  const sorted = [...routes].sort((a, b) => a.duration_s - b.duration_s)
  const flags: Flag[] = []
  for (const route of sorted) {
    const hour = Math.min(route.duration_s / 3600, MAX_HOUR)
    const previous = flags.at(-1)
    const joins = previous && hour - previous.hour < FLAG_GAP_HOURS
    flags.push({ id: route.id, hour, at: joins ? previous.at : hour, slot: joins ? previous.slot + 1 : 0 })
  }
  return flags
}
