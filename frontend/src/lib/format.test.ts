import { describe, expect, it } from 'vitest'
import { formatClock, formatDuration, formatMiles, formatRate, formatWind } from './format'

describe('format', () => {
  it('formats durations', () => {
    expect(formatDuration(56_400)).toBe('15h 40m')
    expect(formatDuration(2_400)).toBe('40m')
  })

  it('formats miles', () => {
    expect(formatMiles(12.345)).toBe('12.3 mi')
    expect(formatMiles(1_012.4)).toBe('1,012 mi')
  })

  it('formats a UTC time in the place it happens', () => {
    expect(formatClock('2026-12-14T13:00:00Z', 'America/Denver')).toBe('Mon 6:00 AM MST')
    expect(formatClock('2026-12-14T13:00:00Z', 'America/Chicago')).toBe('Mon 7:00 AM CST')
  })

  it('shows rain and snow at forecast precision', () => {
    expect(formatRate(0)).toBe('0')
    expect(formatRate(0.004)).toBe('0.004')
    expect(formatRate(0.1)).toBe('0.1')
    expect(formatRate(0.496)).toBe('0.496')
    expect(formatRate(1.106)).toBe('1.106')
  })

  it('never rounds wind up into the next band', () => {
    expect(formatWind(34.9)).toBe('34')
    expect(formatWind(35)).toBe('35')
  })
})
