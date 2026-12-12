import { create } from 'zustand'
import { FieldErrors, streamPlan, streamScenario } from '../api/client'
import type { AssessmentMsg, HeatmapMsg, Place, PlanMessage, RoutesMsg, Scenario, Spacing } from '../api/types'
import { departureMode, nextHourAt } from '../lib/departure'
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
  departureEdited: boolean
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
  plan: () => Promise<void>
  replayStorm: (scenario: Scenario) => Promise<void>
  select: (routeId: string) => void
  hover: (checkpoint: { routeId: string; index: number } | null) => void
  setLayer: (layer: Layer) => void
  setPlaying: (playing: boolean) => void
}

type Stream = (onMessage: (message: PlanMessage) => void, signal: AbortSignal) => Promise<void>

let controller: AbortController | null = null

export const useStore = create<State>((set, get) => {
  async function run(stream: Stream, replay: State['replay']) {
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    clock.set(0)
    set({
      status: 'routing',
      replay,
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
      await stream(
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
      if (!signal.aborted && get().status !== 'done' && get().status !== 'failed') {
        set({ status: 'failed', error: 'The plan stopped before it finished. Try again.' })
      }
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof FieldErrors) set({ status: 'idle', fieldErrors: error.fields })
      else set({ status: 'failed', error: error instanceof Error ? error.message : String(error) })
    }
  }

  return {
    form: { origin: null, destination: null, departureLocal: nextHourAt(), loadLb: 32_000, spacingMi: 25 },
    departureEdited: false,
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

    setForm: (patch) =>
      set((s) => {
        const form = { ...s.form, ...patch }
        const departureEdited = s.departureEdited || 'departureLocal' in patch
        // Until the user picks a time, default to the next hour at the origin.
        if (!departureEdited && patch.origin?.tz) form.departureLocal = nextHourAt(patch.origin.tz)
        return { form, departureEdited, fieldErrors: {} }
      }),

    plan() {
      const { form } = get()
      if (!form.origin || !form.destination) return Promise.resolve()
      const request = {
        origin: form.origin,
        destination: form.destination,
        departure_local: form.departureLocal,
        load_lb: form.loadLb,
        spacing_mi: form.spacingMi,
        mode: departureMode(form.departureLocal),
      }
      return run((onMessage, signal) => streamPlan(request, onMessage, signal), null)
    },

    replayStorm(scenario) {
      const r = scenario.request
      set({
        form: {
          origin: r.origin,
          destination: r.destination,
          departureLocal: r.departure_local,
          loadLb: r.load_lb,
          spacingMi: r.spacing_mi,
        },
        departureEdited: true,
      })
      return run((onMessage, signal) => streamScenario(scenario.id, onMessage, signal), { title: scenario.title })
    },

    select: (selectedRouteId) => set({ selectedRouteId }),
    hover: (hoveredCheckpoint) => set({ hoveredCheckpoint }),
    setLayer: (layer) => set({ layer }),
    setPlaying: (playing) => set({ playing }),
  }
})
