import { useStore } from '../state/store'

const MESSAGES = {
  routing: 'Finding truck routes…',
  assessing: 'Checking the forecast along each route…',
  mapping: 'Loading the weather map…',
} as const

export function MapStatus() {
  const status = useStore((s) => s.status)
  const hasRoutes = useStore((s) => s.routes !== null)

  if (status in MESSAGES) {
    return (
      <p
        role="status"
        className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink/95 py-1.5 pr-3.5 pl-2.5 text-[13px] font-semibold whitespace-nowrap text-white shadow-lg backdrop-blur"
      >
        <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
        {MESSAGES[status as keyof typeof MESSAGES]}
      </p>
    )
  }

  if (hasRoutes || status !== 'idle') return null
  return (
    <div className="pointer-events-none absolute inset-x-4 top-1/2 mx-auto max-w-sm -translate-y-1/2 rounded-2xl bg-white/95 px-5 py-4 text-center shadow-[0_18px_40px_-18px_rgb(16_24_32/0.45)] ring-1 ring-ink/5 backdrop-blur">
      <p className="text-[15px] font-bold">See the weather on every route</p>
      <p className="mt-1 text-[13px] leading-snug text-muted">
        Enter a start and destination, or replay one of the past storms, to compare truck routes hour by hour.
      </p>
    </div>
  )
}
