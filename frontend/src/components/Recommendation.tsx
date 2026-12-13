import { formatClock, formatMiles } from '../lib/format'
import { NO_TRAVEL } from '../lib/levels'
import { useStore } from '../state/store'
import { Shield } from './Shield'

const SIGN = 'rounded-[10px] p-[5px] text-white shadow-[0_10px_24px_-14px_rgb(0_40_28/0.7)]'
const FACE = 'rounded-[7px] border-2 border-white/90 px-4 pt-3.5 pb-4'

/** The recommendation, drawn as an overhead guide sign. */
export function Recommendation() {
  const routes = useStore((s) => s.routes)
  const assessment = useStore((s) => s.assessment)
  const status = useStore((s) => s.status)

  if (!routes) return null

  if (!assessment) {
    if (status === 'failed') return null
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-faint/60 px-4 py-3.5 text-sm text-muted" aria-live="polite">
        <span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-rule border-t-ink" />
        Checking the forecast along {routes.routes.length === 1 ? 'the route' : `${routes.routes.length} routes`} at the
        time the truck reaches each point…
      </div>
    )
  }

  const rec = assessment.recommendation
  const route = routes.routes.find((r) => r.id === rec.route_id)
  if (!route) return null
  const assessed = assessment.routes.find((r) => r.id === rec.route_id)
  const metrics = assessed?.metrics

  if (rec.all_no_travel) {
    const firstStop = assessed?.checkpoints.find((c) => c.level === NO_TRAVEL)
    return (
      <section aria-live="polite" className={`${SIGN} bg-stop`}>
        <div className={FACE}>
          <h2 className="text-[30px] leading-none font-extrabold">Do not depart</h2>
          <p className="mt-2.5 text-[15px] leading-snug font-semibold text-white/90">
            Every route runs into No Travel conditions. If the trip can't wait, {route.label} has the least:{' '}
            {formatMiles(metrics?.miles_by_level.no_travel ?? 0)}.
          </p>
          {firstStop && (
            <p className="mt-2 text-sm text-white/85">
              On {route.label} it starts at mile {Math.round(firstStop.mile)}, around {formatClock(firstStop.eta_utc, firstStop.tz)}.
            </p>
          )}
        </div>
      </section>
    )
  }

  return (
    <section aria-live="polite" className={`${SIGN} bg-sign`}>
      <div className={`${FACE} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3`}>
        <div>
          {route.roads.length > 0 && (
            <div className="mb-2 flex gap-1.5">
              {route.roads.map((road) => (
                <Shield key={road} road={road} size={30} />
              ))}
            </div>
          )}
          <h2 className="text-[30px] leading-none font-extrabold">Take {route.label}</h2>
          <p className="mt-2.5 text-[15px] leading-snug font-semibold text-white/90">{rec.reason}</p>
          {rec.incomplete_forecast && (
            <p className="mt-2 text-sm text-white/80">Part of this route has no forecast yet. Unknown stretches are shown in grey.</p>
          )}
        </div>
        <svg viewBox="0 0 48 48" className="h-11 w-11" aria-hidden>
          <path d="M24 4 40 22H29v22H19V22H8Z" fill="#fff" />
        </svg>
      </div>
    </section>
  )
}
