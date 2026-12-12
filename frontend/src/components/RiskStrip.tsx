import { useEffect, useRef } from 'react'
import type { Checkpoint, Route } from '../api/types'
import { distanceAtSeconds } from '../lib/geo'
import { LEVELS, levelInfo } from '../lib/levels'
import { clock } from '../state/clock'

type Props = { route: Route; checkpoints?: Checkpoint[] }

/** The route as a bar, mile 0 at the left, each stretch coloured by its risk, with the truck's position. */
export function RiskStrip({ route, checkpoints }: Props) {
  const marker = useRef<HTMLDivElement>(null)
  const total = route.distance_mi

  useEffect(() => {
    const totalM = route.timeline.at(-1)?.[0] ?? 1
    return clock.subscribe((hour) => {
      const fraction = distanceAtSeconds(route.timeline, hour * 3600) / totalM
      if (marker.current) marker.current.style.left = `${fraction * 100}%`
    })
  }, [route])

  const summary = checkpoints
    ? LEVELS.map((level, i) => {
        const miles = checkpoints
          .filter((c) => c.level === i)
          .reduce((sum, c) => sum + c.stretch_mi[1] - c.stretch_mi[0], 0)
        return miles > 0 ? `${level.name} ${Math.round(miles)} mi` : null
      })
        .filter(Boolean)
        .join(', ')
    : 'Checking the weather'

  return (
    <div className="relative" role="img" aria-label={`Risk along ${route.label}: ${summary}`}>
      <div className="flex h-2.5 overflow-hidden rounded-sm bg-wash">
        {checkpoints?.map((c) => (
          <div
            key={c.mile}
            style={{
              width: `${((c.stretch_mi[1] - c.stretch_mi[0]) / total) * 100}%`,
              background: levelInfo(c.level).color,
            }}
          />
        ))}
        {!checkpoints && <div className="h-full w-full animate-pulse bg-rule" />}
      </div>
      <div
        ref={marker}
        className="pointer-events-none absolute -top-1 h-[18px] w-[3px] -translate-x-1/2 rounded-full bg-ink ring-2 ring-white"
        style={{ left: '0%' }}
      />
    </div>
  )
}
