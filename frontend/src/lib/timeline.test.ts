import { describe, expect, it } from 'vitest'
import { arrivalFlags, timelineTicks } from './timeline'

describe('timelineTicks', () => {
  const ticks = timelineTicks('2024-05-06T14:00:00Z', 'America/Denver')

  it('ticks every three hours on the origin clock', () => {
    expect(ticks).toHaveLength(16)
    expect(ticks[0]).toEqual({ hour: 1, day: false })
    expect(ticks.at(-1)?.hour).toBe(46)
  })

  it('labels every six hours and names the day at midnight', () => {
    expect(ticks.filter((t) => t.label).map((t) => [t.hour, t.label])).toEqual([
      [4, '12 PM'],
      [10, '6 PM'],
      [16, 'Tue'],
      [22, '6 AM'],
      [28, '12 PM'],
      [34, '6 PM'],
      [40, 'Wed'],
      [46, '6 AM'],
    ])
    expect(ticks.filter((t) => t.day).map((t) => t.hour)).toEqual([16, 40])
  })

  it('starts on the next clock tick after an off-hour departure', () => {
    expect(timelineTicks('2024-05-06T14:30:00Z', 'America/Denver')[0]).toEqual({ hour: 0.5, day: false })
  })
})

describe('arrivalFlags', () => {
  it('groups arrivals that would overlap, earliest first', () => {
    const flags = arrivalFlags([
      { id: 'C', duration_s: 9.3 * 3600 },
      { id: 'A', duration_s: 7.7 * 3600 },
      { id: 'B', duration_s: 8.1 * 3600 },
    ])
    expect(flags.map((f) => [f.id, f.at, f.slot])).toEqual([
      ['A', 7.7, 0],
      ['B', 7.7, 1],
      ['C', 7.7, 2],
    ])
    expect(flags.map((f) => f.hour)).toEqual([7.7, 8.1, 9.3])
  })

  it('keeps distant arrivals apart and pins late ones to the end', () => {
    const flags = arrivalFlags([
      { id: 'A', duration_s: 5 * 3600 },
      { id: 'B', duration_s: 60 * 3600 },
    ])
    expect(flags.map((f) => [f.id, f.at, f.slot])).toEqual([
      ['A', 5, 0],
      ['B', 48, 0],
    ])
  })
})
