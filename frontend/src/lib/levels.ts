import type { Level } from '../api/types'

export const LEVELS = [
  { name: 'Low', color: '#2f9e44' },
  { name: 'Moderate', color: '#f2c94c' },
  { name: 'High', color: '#f2994a' },
  { name: 'Severe', color: '#e03131' },
  { name: 'No Travel', color: '#7b2cbf' },
] as const

export const UNKNOWN = { name: 'Unknown', color: '#adb5bd' } as const

export function levelInfo(level: Level) {
  return level === null ? UNKNOWN : LEVELS[level]
}

const FACTOR_NAMES: Record<string, string> = {
  wind: 'wind',
  rain: 'rain',
  snow: 'snow',
  load: 'load',
}

/** "Wind with a heavy load", "Rain and snow". */
export function describeFactors(factors: string[]) {
  const weather = factors.filter((f) => f !== 'load').map((f) => FACTOR_NAMES[f] ?? f)
  if (weather.length === 0) return ''
  const joined = weather.length > 1 ? `${weather.slice(0, -1).join(', ')} and ${weather.at(-1)}` : weather[0]
  const text = factors.includes('load') ? `${joined} with a heavy load` : joined
  return text[0].toUpperCase() + text.slice(1)
}
