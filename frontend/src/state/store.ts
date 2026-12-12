import { create } from 'zustand'
import { FieldErrors, streamPlan } from '../api/client'
import type { AssessmentMsg, HeatmapMsg, Place, PlanRequest, RoutesMsg, Spacing } from '../api/types'
import { clock } from './clock'

export type Layer = 'risk' | 'wind' | 'rain' | 'snow'
export type Status = 'idle' | 'routing' | 'assessing' | 'mapping' | 'done' | 'failed'

export type Form = {
  origin: Place | null
  destination: Place | null
  departureLocal: string
  loadLb: number
  spacingMi: Spacing
}

type State = {
  form: Form
  replay: { title: string } | null
  status: Status
  fieldErrors: Record<string, string[]>
  error: string | null
  routes: RoutesMsg | null
  assessment: AssessmentMsg | null
  heatmap: HeatmapMsg | null
  selectedRouteId: string | null
  hoveredCheckpoint: { routeId: string; index: number } | null
  layer: Layer
  playing: boolean
  setForm: (patch: Partial<Form>) => void
  plan: (request?: PlanRequest, replayTitle?: string) => Promise<void>
  select: (routeId: string) => void
  hover: (checkpoint: { routeId: string; index: number } | null) => void
  setLayer: (layer: Layer) => void
  setPlaying: (playing: boolean) => void
}

let controller: AbortController | null = null

function nextHour() {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`
}

export const useStore = create<State>((set, get) => ({
  form: { origin: null, destination: null, departureLocal: nextHour(), loadLb: 32_000, spacingMi: 25 },
  replay: null,
  status: 'idle',
  fieldErrors: {},
  error: null,
  routes: null,
  assessment: null,
  heatmap: null,
  selectedRouteId: null,
  hoveredCheckpoint: null,
  layer: 'risk',
  playing: false,

  setForm: (patch) => set((s) => ({ form: { ...s.form, ...patch }, fieldErrors: {} })),

  async plan(request, replayTitle) {
    const { form } = get()
    if (!request) {
      if (!form.origin || !form.destination) return
      request = {
        origin: form.origin,
        destination: form.destination,
        departure_local: form.departureLocal,
        load_lb: form.loadLb,
        spacing_mi: form.spacingMi,
        mode: 'live',
      }
    }

    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    clock.set(0)
    set({
      status: 'routing',
      replay: replayTitle ? { title: replayTitle } : null,
      fieldErrors: {},
      error: null,
      routes: null,
      assessment: null,
      heatmap: null,
      selectedRouteId: null,
      hoveredCheckpoint: null,
      playing: false,
    })

    try {
      await streamPlan(
        request,
        (message) => {
          if (signal.aborted) return
          switch (message.type) {
            case 'routes':
              set({ routes: message, status: 'assessing', selectedRouteId: message.routes[0]?.id ?? null })
              break
            case 'assessment':
              set({ assessment: message, status: 'mapping', selectedRouteId: message.recommendation.route_id })
              break
            case 'heatmap':
              set({ heatmap: message })
              break
            case 'done':
              set({ status: 'done' })
              break
            case 'error':
              set({ status: 'failed', error: message.message })
              break
          }
        },
        signal,
      )
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof FieldErrors) set({ status: 'idle', fieldErrors: error.fields })
      else set({ status: 'failed', error: error instanceof Error ? error.message : String(error) })
    }
  },

  select: (selectedRouteId) => set({ selectedRouteId }),
  hover: (hoveredCheckpoint) => set({ hoveredCheckpoint }),
  setLayer: (layer) => set({ layer }),
  setPlaying: (playing) => set({ playing }),
}))
