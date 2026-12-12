import { describe, expect, it } from 'vitest'
import { departureMode, nextHourAt } from './departure'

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
})
