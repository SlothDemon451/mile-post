import { Fragment, useEffect, useMemo, useRef } from 'react'
import { formatClock, formatDuration } from '../lib/format'
import { LEVELS, UNKNOWN } from '../lib/levels'
import { recommendedId } from '../lib/recommendation'
import { arrivalFlags, timelineTicks } from '../lib/timeline'
import { onBasemap, RAMPS } from '../map/ramps'
import { clock, MAX_HOUR } from '../state/clock'
import { type Layer, useStore } from '../state/store'

const HOURS_PER_SECOND = 4
const LAYERS: { id: Layer; label: string }[] = [
  { id: 'risk', label: 'Risk' },
  { id: 'wind', label: 'Wind' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
]
const pct = (hour: number) => `${(hour / MAX_HOUR) * 100}%`

function Legend({ layer }: { layer: Layer }) {
  if (layer === 'risk') {
    return (
      <ul className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold text-[#d5dbe2] md:gap-x-3.5 md:text-xs">
        {LEVELS.slice(1).map((level) => (
          <li key={level.name} className="flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-[2px]" style={{ background: level.color }} />
            {level.name}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span
            className="h-2 w-3.5 rounded-[2px]"
            style={{ background: `repeating-linear-gradient(135deg, ${UNKNOWN.color} 0 2px, transparent 2px 4px)` }}
          />
          No forecast
        </li>
      </ul>
    )
  }
  const ramp = RAMPS[layer]
  return (
    <div className="w-52 text-[11px] text-faint">
      <div className="h-2 rounded-full" style={{ background: `linear-gradient(to right, ${ramp.colors.map(onBasemap).join(', ')})` }} />
      <div className="mt-1 flex justify-between">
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
  const recommended = useStore((s) => recommendedId(s.assessment))

  const slider = useRef<HTMLInputElement>(null)
  const fill = useRef<HTMLDivElement>(null)
  const knob = useRef<HTMLDivElement>(null)
  const when = useRef<HTMLSpanElement>(null)
  const after = useRef<HTMLSpanElement>(null)

  const ticks = useMemo(() => (routes ? timelineTicks(routes.departure_utc, routes.origin_tz) : []), [routes])
  const flags = useMemo(() => (routes ? arrivalFlags(routes.routes) : []), [routes])

  useEffect(() => {
    if (!routes) return
    const departure = Date.parse(routes.departure_utc)
    const update = (hour: number) => {
      const time = formatClock(new Date(departure + hour * 3_600_000), routes.origin_tz)
      const offset = hour < 0.02 ? 'At departure' : `${formatDuration(hour * 3600)} after departure`
      if (when.current) when.current.textContent = time
      if (after.current) after.current.textContent = offset
      if (fill.current) fill.current.style.width = pct(hour)
      if (knob.current) knob.current.style.left = pct(hour)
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
    <div className="absolute inset-x-2 bottom-2 rounded-2xl bg-ink/95 p-3 text-white md:p-3.5 md:pr-4 shadow-[0_18px_40px_-18px_rgb(10_15_22/0.6)] backdrop-blur md:inset-x-auto md:bottom-4 md:left-1/2 md:w-[min(820px,calc(100%-40px))] md:-translate-x-1/2">
      <div className="flex items-center gap-3 md:gap-3.5">
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          aria-label={playing ? 'Pause' : 'Play the next 48 hours'}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white md:h-11 md:w-11 text-ink hover:bg-white/90 focus-visible:outline-white"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
            {playing ? <path d="M3.5 2h3v12h-3zM9.5 2h3v12h-3z" /> : <path d="M4 2.2v11.6L13.5 8z" />}
          </svg>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span ref={when} className="text-[15px] font-extrabold whitespace-nowrap md:text-[17px]" />
            <span ref={after} className="truncate text-[13px] text-faint" />
          </div>
          <div className="relative mt-6 h-9">
            <div className="absolute inset-x-0 top-2.5 h-1 rounded-full bg-[#3a4757]" />
            <div ref={fill} className="absolute top-2.5 left-0 h-1 rounded-full bg-white" />
            {ticks.map((t) => (
              <Fragment key={t.hour}>
                <span className={`absolute top-[18px] w-px ${t.day ? 'h-2 bg-faint' : 'h-1.5 bg-[#556273]'}`} style={{ left: pct(t.hour) }} />
                {t.label && t.hour > 1 && t.hour < MAX_HOUR - 1 && (
                  <span
                    className="absolute top-[26px] -translate-x-1/2 text-[11px] leading-none whitespace-nowrap text-faint"
                    style={{ left: pct(t.hour) }}
                  >
                    {t.label}
                  </span>
                )}
              </Fragment>
            ))}
            {flags.map((f) => (
              <Fragment key={f.id}>
                <span className="absolute top-1 h-4 w-px bg-[#c9d1da]/70" style={{ left: pct(f.hour) }} />
                <span
                  title={`${routes.routes.find((r) => r.id === f.id)?.label} arrives`}
                  className={`absolute -top-5 rounded px-1 pt-px text-[10px] leading-[13px] font-extrabold text-ink ${
                    f.id === recommended ? 'bg-[#43c48f]' : 'bg-[#c9d1da]'
                  }`}
                  style={{ left: `calc(${pct(f.at)} + ${f.slot * 19}px - 2px)` }}
                >
                  {f.id}
                </span>
              </Fragment>
            ))}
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
              className="peer absolute inset-x-0 top-0 h-6 w-full cursor-pointer opacity-0"
            />
            <div
              ref={knob}
              className="pointer-events-none absolute top-1 -ml-2 h-4 w-4 rounded-full bg-white shadow-[0_0_0_4px_rgb(255_255_255/0.16)] peer-focus-visible:shadow-[0_0_0_5px_rgb(255_255_255/0.45)]"
            />
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/10 pt-2.5 md:mt-2 md:pt-3">
        <div role="radiogroup" aria-label="Map layer" className="flex gap-0.5 rounded-lg bg-night p-[3px] text-[13px] font-semibold">
          {LAYERS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={layer === l.id}
              onClick={() => setLayer(l.id)}
              className={`rounded-md px-3 py-1 focus-visible:outline-white ${layer === l.id ? 'bg-white text-ink' : 'text-[#aab4c0] hover:text-white'}`}
            >
              {l.label}
            </button>
          ))}
        </div>
        {heatmap ? (
          <Legend layer={layer} />
        ) : (
          <span className="text-xs text-faint">{failed ? 'Weather map unavailable' : 'Loading the weather map…'}</span>
        )}
      </div>
    </div>
  )
}
