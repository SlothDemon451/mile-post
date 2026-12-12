import { describe, expect, it } from 'vitest'
import { formatClock, formatDuration, formatMiles, formatRate } from './format'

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

  it('formats rain and snow rates without trailing noise', () => {
    expect(formatRate(0)).toBe('0')
    expect(formatRate(0.004)).toBe('0')
    expect(formatRate(0.1)).toBe('0.10')
    expect(formatRate(1.234)).toBe('1.23')
  })
})
