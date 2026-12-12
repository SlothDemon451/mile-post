export function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}

export function formatMiles(miles: number) {
  const digits = miles < 100 ? 1 : 0
  return `${miles.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })} mi`
}

/** Inches per hour at the forecast's precision, so the number always matches its risk band. */
export function formatRate(inHr: number) {
  return String(Number(inHr.toFixed(3)))
}

/** Whole mph, rounded down: wind bands start on whole numbers. */
export function formatWind(mph: number) {
  return String(Math.floor(mph))
}

const clocks = new Map<string, Intl.DateTimeFormat>()

/** "Mon 6:00 AM MST": a UTC instant on the clock of the place it happens. */
export function formatClock(isoUtc: string | Date, timeZone: string) {
  let format = clocks.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    })
    clocks.set(timeZone, format)
  }
  return format.format(new Date(isoUtc)).replace(',', '')
}

export function formatDate(isoUtc: string, timeZone: string) {
  return new Date(isoUtc).toLocaleDateString('en-US', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
