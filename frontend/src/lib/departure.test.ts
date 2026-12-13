import { describe, expect, it } from 'vitest'
import { calendarLimits, departureMode, nextHourAt, timeOptions } from './departure'

describe('departure', () => {
  const now = new Date('2026-12-14T15:30:00Z')

  it('finds the next full hour on the origin clock', () => {
    expect(nextHourAt('America/New_York', now)).toBe('2026-12-14T11:00')
    expect(nextHourAt('America/Los_Angeles', now)).toBe('2026-12-14T08:00')
  })

  it('rolls over midnight', () => {
    expect(nextHourAt('America/Denver', new Date('2026-12-15T06:45:00Z'))).toBe('2026-12-15T00:00')
  })

  it('replays departures more than two days back', () => {
    expect(departureMode('2024-05-06T08:00', now)).toBe('replay')
    expect(departureMode('2026-12-13T09:00', now)).toBe('live')
    expect(departureMode('2026-12-14T09:00', now)).toBe('live')
  })

  it('limits the calendar to archived weather and a week ahead at the origin', () => {
    const limits = calendarLimits('America/Denver', new Date('2026-12-13T05:00:00Z'))
    expect(limits).toEqual({ first: '2022-01-01', last: '2026-12-19', tooRecent: ['2026-12-10', '2026-12-11'] })
  })

  it('offers departure times every 15 minutes', () => {
    const times = timeOptions()
    expect(times).toHaveLength(96)
    expect(times[0]).toEqual({ value: '00:00', label: '12:00 AM' })
    expect(times[33]).toEqual({ value: '08:15', label: '8:15 AM' })
    expect(times[95]).toEqual({ value: '23:45', label: '11:45 PM' })
  })
})
