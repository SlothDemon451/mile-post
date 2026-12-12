import { useStore } from '../state/store'

const MESSAGES = {
  routing: 'Finding truck routes…',
  assessing: 'Checking the forecast along each route…',
  mapping: 'Loading the weather map…',
} as const

export function MapStatus() {
  const status = useStore((s) => s.status)
  if (!(status in MESSAGES)) return null
  return (
    <p role="status" className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1.5 text-sm shadow ring-1 ring-black/5">
      {MESSAGES[status as keyof typeof MESSAGES]}
    </p>
  )
}
