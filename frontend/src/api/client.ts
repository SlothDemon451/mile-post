import { readNdjson } from './ndjson'
import {
  type PlanMessage,
  type PlanRequest,
  type Place,
  type Scenario,
  planMessageSchema,
  placeSchema,
  scenarioSchema,
} from './types'

const API = import.meta.env.VITE_API_URL ?? ''

export class FieldErrors extends Error {
  fields: Record<string, string[]>

  constructor(fields: Record<string, string[]>) {
    super('Some fields need attention.')
    this.fields = fields
  }
}

export async function streamPlan(
  request: PlanRequest,
  onMessage: (message: PlanMessage) => void,
  signal: AbortSignal,
) {
  const res = await fetch(`${API}/api/plans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
  if (res.status === 400) throw new FieldErrors(flatten((await res.json()).errors))
  await readPlan(res, onMessage)
}

export async function streamScenario(
  id: string,
  onMessage: (message: PlanMessage) => void,
  signal: AbortSignal,
) {
  const res = await fetch(`${API}/api/scenarios/${encodeURIComponent(id)}/plan`, { signal })
  await readPlan(res, onMessage)
}

async function readPlan(res: Response, onMessage: (message: PlanMessage) => void) {
  if (res.status === 429) throw new Error('Too many plans from this network. Wait a few minutes and try again.')
  if (!res.ok) throw new Error(`The planner returned an error (${res.status}). Try again.`)
  await readNdjson(res, (raw) => onMessage(planMessageSchema.parse(raw)))
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const res = await fetch(`${API}/api/places?q=${encodeURIComponent(query)}`, { signal })
  if (!res.ok) throw new Error('Place search is unavailable right now.')
  return placeSchema.array().parse((await res.json()).results)
}

export async function getScenarios(): Promise<Scenario[]> {
  const res = await fetch(`${API}/api/scenarios`)
  if (!res.ok) return []
  return scenarioSchema.array().parse(await res.json())
}

/** DRF nests errors for nested fields; the form only needs one list per top-level field. */
function flatten(errors: Record<string, unknown>): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const [field, value] of Object.entries(errors)) {
    out[field] = Array.isArray(value) ? value.map(String) : Object.values(value as object).flat().map(String)
  }
  return out
}
