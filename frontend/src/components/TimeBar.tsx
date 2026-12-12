import { useEffect, useRef } from 'react'
import { formatClock, formatDuration } from '../lib/format'
import { cssColor, RAMPS } from '../map/ramps'
import { LEVELS, UNKNOWN } from '../lib/levels'
import { clock, MAX_HOUR } from '../state/clock'
import { type Layer, useStore } from '../state/store'

const HOURS_PER_SECOND = 4
const LAYERS: { id: Layer; label: string }[] = [
  { id: 'risk', label: 'Risk' },
  { id: 'wind', label: 'Wind' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
]

function Legend({ layer }: { layer: Layer }) {
  if (layer === 'risk') {
    return (
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {LEVELS.slice(1).map((level) => (
          <li key={level.name} className="flex items-center gap-1">
            <span className="h-2.5 w-3.5 rounded-sm" style={{ background: level.color }} />
            {level.name}
          </li>
        ))}
        <li className="flex items-center gap-1">
          <span
            className="h-2.5 w-3.5 rounded-sm"
            style={{ background: `repeating-linear-gradient(135deg, ${UNKNOWN.color} 0 2px, transparent 2px 4px)` }}
          />
          No forecast
        </li>
      </ul>
    )
  }
  const ramp = RAMPS[layer]
  return (
    <div className="w-48 text-xs">
      <div
        className="h-2.5 rounded-sm"
        style={{ background: `linear-gradient(to right, ${ramp.colors.map((c) => cssColor([c[0], c[1], c[2], Math.max(c[3], 0.08)])).join(', ')})` }}
      />
      <div className="relative mt-0.5 flex justify-between text-muted">
        <span>0</span>
        {ramp.ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
        <span>{ramp.unit}</span>
      </div>
    </div>
  )
}

export function TimeBar() {
  const routes = useStore((s) => s.routes)
  const heatmap = useStore((s) => s.heatmap)
  const failed = useStore((s) => s.status === 'failed')
  const playing = useStore((s) => s.playing)
  const setPlaying = useStore((s) => s.setPlaying)
  const layer = useStore((s) => s.layer)
  const setLayer = useStore((s) => s.setLayer)

  const slider = useRef<HTMLInputElement>(null)
  const when = useRef<HTMLSpanElement>(null)
  const after = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!routes) return
    const departure = Date.parse(routes.departure_utc)
    const update = (hour: number) => {
      const time = formatClock(new Date(departure + hour * 3_600_000), routes.origin_tz)
      const offset = hour < 0.02 ? 'At departure' : `${formatDuration(hour * 3600)} after departure`
      if (when.current) when.current.textContent = time
      if (after.current) after.current.textContent = offset
      if (slider.current) {
        slider.current.value = String(hour)
        slider.current.setAttribute('aria-valuetext', `${time}, ${offset.toLowerCase()}`)
      }
    }
    update(clock.get())
    return clock.subscribe(update)
  }, [routes])

  useEffect(() => {
    if (!playing) return
    if (clock.get() >= MAX_HOUR) clock.set(0)
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const hour = clock.get() + ((now - last) / 1000) * HOURS_PER_SECOND
      last = now
      clock.set(hour)
      if (hour >= MAX_HOUR) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, setPlaying])

  if (!routes) return null

  return (
    <div className="absolute inset-x-2 bottom-2 rounded-xl bg-white/95 p-3 shadow-lg ring-1 ring-black/5 backdrop-blur md:inset-x-auto md:left-1/2 md:w-[min(760px,calc(100%-32px))] md:-translate-x-1/2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          aria-label={playing ? 'Pause' : 'Play the next 48 hours'}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-white hover:bg-ink/90"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
            {playing ? <path d="M3.5 2h3v12h-3zM9.5 2h3v12h-3z" /> : <path d="M4 2.2v11.6L13.5 8z" />}
          </svg>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span ref={when} className="font-semibold" />
            <span ref={after} className="truncate text-muted" />
          </div>
          <input
            ref={slider}
            type="range"
            min={0}
            max={MAX_HOUR}
            step={0.25}
            defaultValue={0}
            aria-label="Time after departure"
            onInput={(e) => {
              setPlaying(false)
              clock.set(Number(e.currentTarget.value))
            }}
            className="time-slider w-full"
          />
        </div>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div role="radiogroup" aria-label="Map layer" className="flex rounded-md border border-rule p-0.5 text-sm">
          {LAYERS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={layer === l.id}
              onClick={() => setLayer(l.id)}
              className={`rounded px-2.5 py-1 ${layer === l.id ? 'bg-ink font-semibold text-white' : 'hover:bg-wash'}`}
            >
              {l.label}
            </button>
          ))}
        </div>
        {heatmap ? (
          <Legend layer={layer} />
        ) : (
          <span className="text-xs text-muted">{failed ? 'Weather map unavailable' : 'Loading the weather map…'}</span>
        )}
      </div>
    </div>
  )
}
