import { formatDate } from '../lib/format'
import { useStore } from '../state/store'

export function Notices() {
  const routes = useStore((s) => s.routes)
  const replay = useStore((s) => s.replay)
  const error = useStore((s) => s.error)
  const status = useStore((s) => s.status)

  return (
    <div className="space-y-2" aria-live="polite">
      {routes?.mode === 'replay' && (
        <p className="rounded-md bg-shield px-3 py-2 text-sm text-white">
          Replaying archived weather from {formatDate(routes.departure_utc, routes.origin_tz)}
          {replay ? `: ${replay.title}` : ''}.
        </p>
      )}
      {status === 'failed' && error && (
        <p role="alert" className="rounded-md border border-stop/40 bg-stop/5 px-3 py-2 text-sm text-stop">
          {error}
        </p>
      )}
      {routes?.notices.map((notice) => (
        <p key={notice} className="rounded-md bg-wash px-3 py-2 text-sm text-muted">
          {notice}
        </p>
      ))}
    </div>
  )
}
