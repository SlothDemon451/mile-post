import type { Spacing } from '../api/types'
import { useStore } from '../state/store'
import { PlaceInput } from './PlaceInput'

const SPACINGS: Spacing[] = [10, 25, 50]

export function TripForm() {
  const form = useStore((s) => s.form)
  const setForm = useStore((s) => s.setForm)
  const plan = useStore((s) => s.plan)
  const status = useStore((s) => s.status)
  const errors = useStore((s) => s.fieldErrors)
  const originTz = useStore((s) => s.form.origin?.tz ?? s.routes?.origin_tz)

  const busy = status === 'routing' || status === 'assessing'
  const ready = form.origin && form.destination

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void plan()
      }}
    >
      <div className="relative space-y-3">
        <PlaceInput label="From" value={form.origin} onChange={(origin) => setForm({ origin })} errors={errors.origin} />
        <PlaceInput
          label="To"
          value={form.destination}
          onChange={(destination) => setForm({ destination })}
          errors={errors.destination}
        />
        <button
          type="button"
          aria-label="Swap origin and destination"
          title="Swap origin and destination"
          onClick={() => setForm({ origin: form.destination, destination: form.origin })}
          className="absolute top-[52px] right-3 z-10 grid h-8 w-8 place-items-center rounded-full border border-rule bg-white text-muted hover:text-ink"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M5 2v11M2 10l3 3 3-3M11 14V3M8 6l3-3 3 3" />
          </svg>
        </button>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3">
        <div className="min-w-0">
          <label htmlFor="departure" className="mb-1 block text-sm font-semibold">
            Departure
          </label>
          <input
            id="departure"
            type="datetime-local"
            value={form.departureLocal}
            onChange={(e) => setForm({ departureLocal: e.target.value })}
            aria-describedby="departure-hint"
            aria-invalid={errors.departure_local ? true : undefined}
            className="w-full min-w-0 rounded-md border border-rule bg-white px-2.5 py-2 text-[15px] focus:border-ink"
          />
          <p id="departure-hint" className="mt-1 text-xs text-muted">
            Local time at the origin{originTz ? ` (${originTz.replace('_', ' ')})` : ''}. Past dates replay archived
            weather.
          </p>
        </div>
        <div>
          <label htmlFor="load" className="mb-1 block text-sm font-semibold">
            Load
          </label>
          <div className="flex items-center rounded-md border border-rule bg-white focus-within:border-ink">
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
              className="w-full min-w-0 rounded-md bg-transparent px-2.5 py-2 text-[15px] focus:outline-none"
            />
            <span className="pr-2.5 text-sm text-muted">lb</span>
          </div>
        </div>
      </div>
      {[...(errors.departure_local ?? []), ...(errors.load_lb ?? [])].map((e) => (
        <p key={e} className="-mt-2 text-sm text-stop">
          {e}
        </p>
      ))}

      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Check the weather every</legend>
        <div className="grid grid-cols-3 rounded-md border border-rule p-0.5">
          {SPACINGS.map((spacing) => (
            <label
              key={spacing}
              className={`cursor-pointer rounded py-1.5 text-center text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-shield ${
                form.spacingMi === spacing ? 'bg-ink font-semibold text-white' : 'text-ink hover:bg-wash'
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
      </fieldset>

      <button
        type="submit"
        disabled={!ready || busy}
        className="w-full rounded-md bg-ink py-2.5 font-semibold text-white transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:bg-muted/40"
      >
        {busy ? 'Planning…' : 'Plan routes'}
      </button>
    </form>
  )
}
