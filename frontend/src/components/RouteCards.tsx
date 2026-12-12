import { formatClock, formatDuration, formatMiles } from '../lib/format'
import { levelInfo } from '../lib/levels'
import { useStore } from '../state/store'
import { RiskStrip } from './RiskStrip'
import { Shield } from './Shield'

export function RouteCards() {
  const routes = useStore((s) => s.routes)
  const assessment = useStore((s) => s.assessment)
  const selected = useStore((s) => s.selectedRouteId)
  const select = useStore((s) => s.select)

  if (!routes) return null
  const recommended = assessment?.recommendation.route_id

  return (
    <div className="space-y-2" role="radiogroup" aria-label="Routes">
      {routes.routes.map((route) => {
        const assessed = assessment?.routes.find((r) => r.id === route.id)
        const metrics = assessed?.metrics
        const arrivalTz = assessed?.checkpoints.at(-1)?.tz ?? routes.origin_tz
        const isSelected = route.id === selected
        const worst = metrics ? levelInfo(metrics.worst_level) : null

        return (
          <button
            key={route.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => select(route.id)}
            className={`block w-full rounded-lg border bg-white p-3 text-left transition-colors ${
              isSelected ? 'border-ink ring-1 ring-ink' : 'border-rule hover:border-muted'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold">{route.label}</span>
                {route.roads.map((road) => (
                  <Shield key={road} road={road} />
                ))}
              </div>
              {route.id === recommended && (
                <span className="rounded bg-sign px-1.5 py-0.5 text-xs font-semibold text-white">Recommended</span>
              )}
            </div>
            <dl className="mt-1.5 grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted">Distance</dt>
                <dd className="font-semibold">{formatMiles(route.distance_mi)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Drive time</dt>
                <dd className="font-semibold">{formatDuration(route.duration_s)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Arrives</dt>
                <dd className="font-semibold">{formatClock(route.arrival_utc, arrivalTz)}</dd>
              </div>
            </dl>
            <div className="mt-3">
              <RiskStrip route={route} checkpoints={assessed?.checkpoints} />
            </div>
            {metrics && worst && (
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: worst.color }} />
                  Worst: {worst.name}
                </span>
                {metrics.miles_by_level.no_travel > 0 && (
                  <span>No Travel {formatMiles(metrics.miles_by_level.no_travel)}</span>
                )}
                <span>Severe {formatMiles(metrics.miles_by_level.severe)}</span>
                <span>High {formatMiles(metrics.miles_by_level.high)}</span>
                {metrics.unknown_miles > 0 && <span>Unknown {formatMiles(metrics.unknown_miles)}</span>}
              </p>
            )}
          </button>
        )
      })}
    </div>
  )
}
