import { useStore } from '../state/store'
import { formatMiles } from '../lib/format'
import { Shield } from './Shield'

/** The recommendation, drawn as an overhead guide sign. */
export function Recommendation() {
  const routes = useStore((s) => s.routes)
  const assessment = useStore((s) => s.assessment)
  const status = useStore((s) => s.status)

  if (!routes) return null

  if (!assessment) {
    if (status === 'failed') return null
    return (
      <div className="rounded-lg border-2 border-dashed border-rule p-4 text-sm text-muted" aria-live="polite">
        Checking the forecast along {routes.routes.length === 1 ? 'the route' : `${routes.routes.length} routes`} at the
        time the truck reaches each point…
      </div>
    )
  }

  const rec = assessment.recommendation
  const route = routes.routes.find((r) => r.id === rec.route_id)
  if (!route) return null
  const metrics = assessment.routes.find((r) => r.id === rec.route_id)?.metrics

  if (rec.all_no_travel) {
    return (
      <section aria-live="polite" className="rounded-lg bg-stop p-1 text-white shadow-sm">
        <div className="rounded-md border-2 border-white px-4 py-3">
          <h2 className="text-2xl leading-tight font-extrabold">Do not depart</h2>
          <p className="mt-1 text-[15px] leading-snug">
            Every route runs into No Travel conditions. If the trip can't wait, {route.label} has the least:{' '}
            {formatMiles(metrics?.miles_by_level.no_travel ?? 0)}.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section aria-live="polite" className="rounded-lg bg-sign p-1 text-white shadow-sm">
      <div className="rounded-md border-2 border-white px-4 pt-3 pb-3.5">
        {route.roads.length > 0 && (
          <div className="mb-1.5 flex gap-1.5">
            {route.roads.map((road) => (
              <Shield key={road} road={road} />
            ))}
          </div>
        )}
        <h2 className="text-[28px] leading-none font-extrabold">Take {route.label}</h2>
        <p className="mt-2 text-[15px] leading-snug text-white/90">{rec.reason}</p>
        {rec.incomplete_forecast && (
          <p className="mt-2 text-sm text-white/80">
            Part of this route has no forecast yet. Unknown stretches are shown in grey.
          </p>
        )}
      </div>
    </section>
  )
}
