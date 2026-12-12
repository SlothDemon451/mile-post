import { formatClock, formatRate, formatWind } from '../lib/format'
import { describeFactors, levelInfo } from '../lib/levels'
import { useStore } from '../state/store'

const dash = <span className="text-muted">–</span>

function Passes({ eta, tz }: { eta: string; tz: string }) {
  const text = formatClock(eta, tz)
  const cut = text.lastIndexOf(' ')
  return (
    <>
      {text.slice(0, cut)}
      <span className="block text-xs text-muted">{text.slice(cut + 1)}</span>
    </>
  )
}

export function CheckpointList() {
  const assessment = useStore((s) => s.assessment)
  const selected = useStore((s) => s.selectedRouteId)
  const hover = useStore((s) => s.hover)
  const routes = useStore((s) => s.routes)

  const route = assessment?.routes.find((r) => r.id === selected)
  if (!route || !routes) return null
  const label = routes.routes.find((r) => r.id === route.id)?.label

  return (
    <section>
      <h3 className="mb-2 font-semibold">
        Checkpoints on {label}, every {routes.spacing_mi} miles
      </h3>
      <div className="overflow-x-auto rounded-lg border border-rule">
        <table className="w-full text-sm">
          <thead className="bg-wash text-left text-xs text-muted">
            <tr>
              <th className="px-1.5 py-1.5 font-semibold">Mile</th>
              <th className="px-1.5 py-1.5 font-semibold">Truck passes</th>
              <th className="px-1.5 py-1.5 text-right font-semibold">Wind</th>
              <th className="px-1.5 py-1.5 text-right font-semibold">Rain</th>
              <th className="px-1.5 py-1.5 text-right font-semibold">Snow</th>
              <th className="px-1.5 py-1.5 font-semibold">Risk</th>
            </tr>
          </thead>
          <tbody onMouseLeave={() => hover(null)}>
            {route.checkpoints.map((c, index) => {
              const level = levelInfo(c.level)
              return (
                <tr
                  key={c.mile}
                  onMouseEnter={() => hover({ routeId: route.id, index })}
                  className="border-t border-rule hover:bg-wash"
                >
                  <td className="px-1.5 py-1.5">{Math.round(c.mile)}</td>
                  <td className="px-1.5 py-1.5 whitespace-nowrap">
                    <Passes eta={c.eta_utc} tz={c.tz} />
                  </td>
                  <td className="px-1.5 py-1.5 text-right whitespace-nowrap">
                    {c.wind_mph === null ? dash : `${formatWind(c.wind_mph)} mph`}
                    {c.gust_mph !== null && <span className="block text-xs text-muted">gusts {formatWind(c.gust_mph)}</span>}
                  </td>
                  <td className="px-1.5 py-1.5 text-right">{c.rain_in_hr === null ? dash : formatRate(c.rain_in_hr)}</td>
                  <td className="px-1.5 py-1.5 text-right">{c.snow_in_hr === null ? dash : formatRate(c.snow_in_hr)}</td>
                  <td className="px-1.5 py-1.5">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: level.color }} />
                      {level.name}
                    </span>
                    {c.factors.length > 0 && c.level !== 0 && (
                      <span className="block text-xs text-muted">{describeFactors(c.factors)}</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-xs text-muted">Rain and snow in inches per hour. Times are local to each checkpoint.</p>
    </section>
  )
}
