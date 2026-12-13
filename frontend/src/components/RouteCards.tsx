import { formatClock, formatDuration, formatMiles } from '../lib/format'
import { LEVELS, UNKNOWN } from '../lib/levels'
import { leastNoTravelId, recommendedId } from '../lib/recommendation'
import { useStore } from '../state/store'
import { RiskStrip } from './RiskStrip'
import { Shield } from './Shield'

const SHOWN = [
  { key: 'no_travel', color: LEVELS[4].color, name: 'No Travel' },
  { key: 'severe', color: LEVELS[3].color, name: 'Severe' },
  { key: 'high', color: LEVELS[2].color, name: 'High' },
] as const

export function RouteCards() {
  const routes = useStore((s) => s.routes)
  const assessment = useStore((s) => s.assessment)
  const selected = useStore((s) => s.selectedRouteId)
  const select = useStore((s) => s.select)

  if (!routes) return null
  const recommended = recommendedId(assessment)
  const leastNoTravel = leastNoTravelId(assessment)

  return (
    <section>
      <h2 className="mb-2 text-[13px] font-bold text-muted">Routes</h2>
      <div className="overflow-hidden rounded-xl border border-rule bg-white" role="radiogroup" aria-label="Routes">
        {routes.routes.map((route) => {
          const assessed = assessment?.routes.find((r) => r.id === route.id)
          const metrics = assessed?.metrics
          const arrivalTz = assessed?.checkpoints.at(-1)?.tz ?? routes.origin_tz
          const isSelected = route.id === selected
          const isRecommended = route.id === recommended
          const risky = metrics ? SHOWN.filter((s) => metrics.miles_by_level[s.key] > 0) : []

          return (
            <button
              key={route.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => select(route.id)}
              className={`block w-full border-rule py-3 pr-3.5 pl-4 text-left transition-colors not-first:border-t focus-visible:-outline-offset-2 ${
                isSelected ? 'bg-[#fbfcfd] shadow-[inset_3px_0_0_var(--color-ink)]' : 'hover:bg-wash/60'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full pt-px text-[13px] font-extrabold text-white ${
                    isRecommended ? 'bg-sign' : isSelected ? 'bg-ink' : 'bg-muted'
                  }`}
                >
                  {route.id}
                </span>
                {route.roads.map((road) => (
                  <Shield key={road} road={road} size={26} />
                ))}
                <span className="ml-auto text-right">
                  <span className="block text-[17px] leading-none font-extrabold">{formatDuration(route.duration_s)}</span>
                  {isRecommended && <span className="mt-1 block text-xs font-bold text-sign">Recommended</span>}
                  {route.id === leastNoTravel && (
                    <span className="mt-1 block text-xs font-bold text-stop">Least No Travel</span>
                  )}
                </span>
              </div>
              <p className="mt-1 ml-8 text-[13px] text-muted">
                {formatMiles(route.distance_mi)}, arrives {formatClock(route.arrival_utc, arrivalTz)}
              </p>
              <div className="mt-2.5 ml-8">
                <RiskStrip route={route} checkpoints={assessed?.checkpoints} />
              </div>
              <p className="mt-2 ml-8 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] font-semibold">
                {!metrics && <span className="font-normal text-muted">Checking the weather…</span>}
                {metrics && risky.length === 0 && <span className="text-sign">No high-risk miles</span>}
                {risky.map((s) => (
                  <span key={s.key} className="inline-flex items-center gap-1.5">
                    <i className="h-2 w-2 rounded-[2px]" style={{ background: s.color }} />
                    {s.name} {formatMiles(metrics!.miles_by_level[s.key])}
                  </span>
                ))}
                {metrics && metrics.unknown_miles > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <i className="h-2 w-2 rounded-[2px]" style={{ background: UNKNOWN.color }} />
                    No forecast {formatMiles(metrics.unknown_miles)}
                  </span>
                )}
              </p>
            </button>
          )
        })}
      </div>
    </section>
  )
}
