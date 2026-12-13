import { formatDate } from '../lib/format'
import { useStore } from '../state/store'

export function Notices() {
  const routes = useStore((s) => s.routes)
  const replay = useStore((s) => s.replay)
  const error = useStore((s) => s.error)
  const status = useStore((s) => s.status)

  return (
    <div className="space-y-2 empty:hidden" aria-live="polite">
      {routes?.mode === 'replay' && (
        <p className="flex items-start gap-2 text-[13px] leading-snug text-muted">
          <svg viewBox="0 0 16 16" className="mt-px h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2.5v2.6h2.6M8 5v3.2l2 1.3" />
          </svg>
          <span>
            Archived weather from <b className="font-semibold text-ink">{formatDate(routes.departure_utc, routes.origin_tz)}</b>
            {replay ? `: ${replay.title}` : ''}
          </span>
        </p>
      )}
      {status === 'failed' && error && (
        <p role="alert" className="rounded-xl border border-stop/25 bg-stop/5 px-3.5 py-2.5 text-sm text-stop">
          {error}
        </p>
      )}
      {routes?.notices.map((notice) => (
        <p key={notice} className="rounded-xl border border-rule bg-white px-3.5 py-2.5 text-sm text-muted">
          {notice}
        </p>
      ))}
    </div>
  )
}
