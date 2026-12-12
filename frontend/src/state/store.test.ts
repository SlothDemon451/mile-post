import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { streamPlan } from '../api/client'
import type { Place } from '../api/types'
import { useStore } from './store'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  streamPlan: vi.fn(),
}))

const denver: Place = { label: 'Denver, CO', lat: 39.74, lon: -104.99, tz: 'America/Denver' }
const chicago: Place = { label: 'Chicago, IL', lat: 41.88, lon: -87.63, tz: 'America/Chicago' }
const initial = useStore.getState()

beforeEach(() => {
  useStore.setState(initial, true)
  vi.mocked(streamPlan).mockReset().mockResolvedValue()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('store', () => {
  it('defaults the departure to the next hour at the origin', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-14T15:30:00Z'))
    useStore.getState().setForm({ origin: denver })
    expect(useStore.getState().form.departureLocal).toBe('2026-12-14T09:00')
  })

  it('keeps a departure the user picked when the origin changes', () => {
    useStore.getState().setForm({ departureLocal: '2026-12-20T06:00' })
    useStore.getState().setForm({ origin: denver })
    expect(useStore.getState().form.departureLocal).toBe('2026-12-20T06:00')
  })

  it('plans a past departure as a replay', async () => {
    useStore.getState().setForm({ origin: denver, destination: chicago, departureLocal: '2024-05-06T08:00' })
    await useStore.getState().plan()
    expect(vi.mocked(streamPlan).mock.calls[0][0].mode).toBe('replay')
  })

  it('reports a stream that ends before the plan is done', async () => {
    useStore.getState().setForm({ origin: denver, destination: chicago })
    await useStore.getState().plan()
    expect(vi.mocked(streamPlan).mock.calls[0][0].mode).toBe('live')
    expect(useStore.getState().status).toBe('failed')
  })
})
