import { useEffect, useState } from 'react'
import { getScenarios } from '../api/client'
import type { Scenario } from '../api/types'
import { useStore } from '../state/store'

export function StormPicker() {
  const [scenarios, setScenarios] = useState<Scenario[]>([])
  const plan = useStore((s) => s.plan)
  const setForm = useStore((s) => s.setForm)

  useEffect(() => {
    getScenarios().then(setScenarios, () => setScenarios([]))
  }, [])

  if (scenarios.length === 0) return null

  return (
    <section>
      <h3 className="font-semibold">Replay a past storm</h3>
      <p className="mb-2 text-sm text-muted">Live weather is often calm. These trips use the archived forecast from real events.</p>
      <ul className="space-y-2">
        {scenarios.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => {
                const r = s.request
                setForm({
                  origin: r.origin,
                  destination: r.destination,
                  departureLocal: r.departure_local,
                  loadLb: r.load_lb,
                  spacingMi: r.spacing_mi,
                })
                void plan(r, s.title)
              }}
              className="block w-full rounded-lg border border-rule p-3 text-left hover:border-muted"
            >
              <span className="block font-semibold">{s.title}</span>
              <span className="block text-sm text-muted">{s.summary}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
