import { formatClock, formatRate, formatWind } from '../lib/format'
import { describeFactors, levelInfo } from '../lib/levels'
import { useStore } from '../state/store'

const dash = <span className="text-faint">–</span>
const CELL = 'px-2 py-2 first:pl-3.5 last:pr-3.5'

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
      <h2 className="mb-2 text-[13px] font-bold text-muted">
        Checkpoints on {label}, every {routes.spacing_mi} miles
      </h2>
      <div className="overflow-x-auto rounded-xl border border-rule bg-white">
        <table className="w-full text-[13px]">
          <thead className="border-b border-rule bg-[#fafbfc] text-left text-xs text-muted">
            <tr>
              <th className={`${CELL} font-semibold`}>Mile</th>
              <th className={`${CELL} font-semibold`}>Truck passes</th>
              <th className={`${CELL} text-right font-semibold`}>Wind</th>
              <th className={`${CELL} text-right font-semibold`}>Rain</th>
              <th className={`${CELL} text-right font-semibold`}>Snow</th>
              <th className={`${CELL} font-semibold`}>Risk</th>
            </tr>
          </thead>
          <tbody onMouseLeave={() => hover(null)}>
            {route.checkpoints.map((c, index) => {
              const level = levelInfo(c.level)
              return (
                <tr
                  key={c.mile}
                  onMouseEnter={() => hover({ routeId: route.id, index })}
                  className="align-top not-first:border-t not-first:border-[#eef1f4] hover:bg-wash/70"
                >
                  <td className={`${CELL} font-bold`}>{Math.round(c.mile)}</td>
                  <td className={`${CELL} whitespace-nowrap`}>
                    <Passes eta={c.eta_utc} tz={c.tz} />
                  </td>
                  <td className={`${CELL} text-right whitespace-nowrap`}>
                    {c.wind_mph === null ? dash : `${formatWind(c.wind_mph)} mph`}
                    {c.gust_mph !== null && <span className="block text-xs text-muted">gusts {formatWind(c.gust_mph)}</span>}
                  </td>
                  <td className={`${CELL} text-right`}>{c.rain_in_hr === null ? dash : formatRate(c.rain_in_hr)}</td>
                  <td className={`${CELL} text-right`}>{c.snow_in_hr === null ? dash : formatRate(c.snow_in_hr)}</td>
                  <td className={`${CELL} min-w-[6rem]`}>
                    <span className="inline-flex items-center gap-1.5 font-bold whitespace-nowrap">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: level.color }} />
                      {level.name}
                    </span>
                    {c.factors.length > 0 && c.level !== 0 && (
                      <span className="block text-xs leading-snug text-muted">{describeFactors(c.factors)}</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 px-0.5 text-xs text-muted">Rain and snow in inches per hour. Times are local to each checkpoint.</p>
    </section>
  )
}
