import type { Spacing } from '../api/types'
import { formatZone } from '../lib/format'
import { useStore } from '../state/store'
import { DepartureField } from './DepartureField'
import { PlaceInput } from './PlaceInput'

const SPACINGS: Spacing[] = [10, 25, 50]
const ROW = 'relative px-3.5 py-2.5 focus-within:shadow-[inset_0_0_0_2px_var(--color-ink)]'

export function TripForm() {
  const form = useStore((s) => s.form)
  const setForm = useStore((s) => s.setForm)
  const plan = useStore((s) => s.plan)
  const status = useStore((s) => s.status)
  const errors = useStore((s) => s.fieldErrors)
  const originTz = useStore((s) => s.form.origin?.tz ?? s.routes?.origin_tz)

  const busy = status === 'routing' || status === 'assessing'
  const ready = form.origin && form.destination
  const tripErrors = [...(errors.departure_local ?? []), ...(errors.load_lb ?? [])]

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        void plan()
      }}
    >
      <div className="relative rounded-xl border border-rule bg-white">
        <div className={`${ROW} grid grid-cols-[1.5rem_minmax(0,1fr)] items-center rounded-t-xl pr-14`}>
          <span aria-hidden className="h-2.5 w-2.5 justify-self-center rounded-full border-[2.5px] border-ink bg-white" />
          <PlaceInput label="From" value={form.origin} onChange={(origin) => setForm({ origin })} errors={errors.origin} />
        </div>
        <span aria-hidden className="pointer-events-none absolute top-[37px] left-[22px] h-[36px] border-l-2 border-dotted border-faint/60" />
        <div className={`${ROW} grid grid-cols-[1.5rem_minmax(0,1fr)] items-center border-t border-rule pr-14`}>
          <span aria-hidden className="h-2.5 w-2.5 justify-self-center rounded-[3px] bg-ink" />
          <PlaceInput
            label="To"
            value={form.destination}
            onChange={(destination) => setForm({ destination })}
            errors={errors.destination}
          />
        </div>
        <button
          type="button"
          aria-label="Swap origin and destination"
          title="Swap origin and destination"
          onClick={() => setForm({ origin: form.destination, destination: form.origin })}
          className="absolute top-[45px] right-3 z-10 grid h-8 w-8 place-items-center rounded-full border border-rule bg-white text-muted hover:border-faint hover:text-ink"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M5 2v11M2 10l3 3 3-3M11 14V3M8 6l3-3 3 3" />
          </svg>
        </button>

        <div className="relative grid border-t border-rule sm:grid-cols-[minmax(0,1fr)_8rem]">
          <DepartureField
            value={form.departureLocal}
            onChange={(departureLocal) => setForm({ departureLocal })}
            timeZone={originTz}
            invalid={Boolean(errors.departure_local)}
            describedBy="departure-hint"
          />
          <div className={`${ROW} border-t border-rule sm:border-t-0 sm:border-l`}>
            <label htmlFor="load" className="block text-xs font-semibold text-muted">
              Load
            </label>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <input
                id="load"
                type="number"
                inputMode="numeric"
                min={1}
                max={80_000}
                step={1}
                value={form.loadLb}
                onChange={(e) => setForm({ loadLb: Number(e.target.value) })}
                aria-invalid={errors.load_lb ? true : undefined}
                className="w-full min-w-0 [appearance:textfield] bg-transparent text-[15px] font-semibold focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <span className="text-sm text-muted">lb</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-rule px-3.5 py-2.5">
          <span id="spacing-label" className="text-xs font-semibold text-muted">
            Check the weather every
          </span>
          <div role="radiogroup" aria-labelledby="spacing-label" className="flex gap-0.5 rounded-lg bg-wash p-[3px]">
            {SPACINGS.map((spacing) => (
              <label
                key={spacing}
                className={`cursor-pointer rounded-md px-3 py-1 text-[13px] font-semibold whitespace-nowrap has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-shield ${
                  form.spacingMi === spacing
                    ? 'bg-white text-ink shadow-[0_1px_2px_rgb(16_24_32/0.12),0_0_0_1px_rgb(16_24_32/0.06)]'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <input
                  type="radio"
                  name="spacing"
                  value={spacing}
                  checked={form.spacingMi === spacing}
                  onChange={() => setForm({ spacingMi: spacing })}
                  className="sr-only"
                />
                {spacing} mi
              </label>
            ))}
          </div>
        </div>
      </div>

      {tripErrors.map((e) => (
        <p key={e} className="text-sm text-stop">
          {e}
        </p>
      ))}
      <p id="departure-hint" className="px-0.5 text-xs leading-relaxed text-muted">
        Times are local to the origin{originTz ? ` (${formatZone(originTz)})` : ''}. Past dates replay archived weather.
      </p>

      <button
        type="submit"
        disabled={!ready || busy}
        className="flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-ink text-[15px] font-bold text-white transition-colors hover:bg-night disabled:cursor-not-allowed disabled:bg-ink/25"
      >
        {busy && <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
        {busy ? 'Planning routes…' : 'Plan routes'}
      </button>
    </form>
  )
}
