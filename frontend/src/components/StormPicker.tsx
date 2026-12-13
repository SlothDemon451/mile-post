import { type ReactNode, useEffect, useState } from 'react'
import { getScenarios } from '../api/client'
import type { Scenario } from '../api/types'
import { useStore } from '../state/store'

const ICON_PROPS = { viewBox: '0 0 18 18', className: 'h-[18px] w-[18px]', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': true } as const

const ICONS: Record<string, ReactNode> = {
  wind: (
    <svg {...ICON_PROPS}>
      <path d="M2 7h9a2.5 2.5 0 1 0-2.5-2.5M2 11h12a2.5 2.5 0 1 1-2.5 2.5M2 15h5" />
    </svg>
  ),
  snow: (
    <svg {...ICON_PROPS}>
      <path d="M9 1.5v15M2.5 5.25l13 7.5M2.5 12.75l13-7.5M7 2.5 9 4.2l2-1.7M7 15.5l2-1.7 2 1.7" />
    </svg>
  ),
  rain: (
    <svg {...ICON_PROPS}>
      <path d="M4.5 10.5a3.5 3.5 0 0 1 .3-7 4.5 4.5 0 0 1 8.6 1.5 3 3 0 0 1-.4 5.5M6 13l-1 3M9.5 12l-1 3.5M13 13l-1 3" />
    </svg>
  ),
}

const iconFor = (id: string) => ICONS[Object.keys(ICONS).find((kind) => id.includes(kind)) ?? 'rain']

export function StormPicker() {
  const [scenarios, setScenarios] = useState<Scenario[]>([])
  const replayStorm = useStore((s) => s.replayStorm)

  useEffect(() => {
    getScenarios().then(setScenarios, () => setScenarios([]))
  }, [])

  if (scenarios.length === 0) return null

  return (
    <section>
      <h2 className="text-[13px] font-bold text-muted">Replay a past storm</h2>
      <p className="mt-0.5 mb-2 text-[13px] text-muted">Live weather is often calm. These trips replay the forecast from real storms.</p>
      <ul className="overflow-hidden rounded-xl border border-rule bg-white">
        {scenarios.map((s) => (
          <li key={s.id} className="not-first:border-t not-first:border-rule">
            <button
              type="button"
              onClick={() => void replayStorm(s)}
              className="grid w-full grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-3 px-3.5 py-3 text-left hover:bg-wash/60 focus-visible:-outline-offset-2"
            >
              <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-wash text-ink">{iconFor(s.id)}</span>
              <span>
                <span className="block text-sm font-bold">{s.title}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-muted">{s.summary}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
