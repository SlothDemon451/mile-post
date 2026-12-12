const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

/** "YYYY-MM-DDTHH:00" for the next full hour on the clock in `timeZone` (the browser's if omitted). */
export function nextHourAt(timeZone?: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(now.getTime() + HOUR_MS))
  const part = (type: string) => parts.find((p) => p.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:00`
}

/** Departures more than two days back replay the archived forecast. */
export function departureMode(departureLocal: string, now = new Date()): 'live' | 'replay' {
  return departureLocal < nextHourAt(undefined, new Date(now.getTime() - 2 * DAY_MS)) ? 'replay' : 'live'
}
