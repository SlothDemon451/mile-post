const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const MAX_DAYS_AHEAD = 7
const ARCHIVE_START = '2022-01-01'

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

function dateAt(timeZone: string | undefined, instant: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant)
}

/** Days the calendar offers: archived weather from 2022 up to a week ahead, minus the two days too recent to replay. */
export function calendarLimits(timeZone?: string, now = new Date()) {
  const daysAgo = (days: number) => dateAt(timeZone, new Date(now.getTime() - days * DAY_MS))
  return {
    first: ARCHIVE_START,
    last: daysAgo(-MAX_DAYS_AHEAD),
    tooRecent: [daysAgo(2), daysAgo(1)] as [string, string],
  }
}

/** For each month of `year`, whether any of its days falls between `first` and `last` ("YYYY-MM-DD"). */
export function openMonths(year: number, first: string, last: string) {
  return Array.from({ length: 12 }, (_, m) => {
    const prefix = `${year}-${String(m + 1).padStart(2, '0')}`
    return `${prefix}-01` <= last && `${prefix}-31` >= first
  })
}

const timeLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })

/** Every quarter hour of the day, as "HH:mm" values with "8:15 AM" labels. */
export function timeOptions() {
  return Array.from({ length: 96 }, (_, i) => {
    const minutes = i * 15
    const value = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    return { value, label: timeLabel.format(Date.UTC(2000, 0, 1, 0, minutes)).replace('\u202f', ' ') }
  })
}
