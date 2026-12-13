import { CheckpointList } from './components/CheckpointList'
import { MapStatus } from './components/MapStatus'
import { Notices } from './components/Notices'
import { Recommendation } from './components/Recommendation'
import { RouteCards } from './components/RouteCards'
import { StormPicker } from './components/StormPicker'
import { TimeBar } from './components/TimeBar'
import { TripForm } from './components/TripForm'
import { MapView } from './map/MapView'

function Mark() {
  return (
    <svg viewBox="0 0 26 40" className="h-10 w-[26px] shrink-0" aria-hidden>
      <rect width="26" height="40" rx="4" fill="var(--color-sign)" />
      <rect x="2.5" y="2.5" width="21" height="35" rx="2.5" fill="none" stroke="#fff" strokeWidth="1.5" />
      <text x="13" y="17" fill="#fff" fontSize="7" fontWeight="800" textAnchor="middle">
        MILE
      </text>
      <text x="13" y="30" fill="#fff" fontSize="12" fontWeight="800" textAnchor="middle">
        48
      </text>
    </svg>
  )
}

export default function App() {
  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      <aside className="min-h-0 flex-1 overflow-y-auto bg-wash md:w-[420px] md:flex-none md:border-r md:border-rule lg:w-[480px]">
        <div className="space-y-5 px-5 pt-5 pb-8">
          <header className="flex items-center gap-3">
            <Mark />
            <div>
              <h1 className="text-[22px] leading-none font-extrabold tracking-[-0.01em]">Milepost</h1>
              <p className="mt-1 text-[13px] leading-snug text-muted">
                Compare truck routes by the weather each one drives through.
              </p>
            </div>
          </header>
          <TripForm />
          <Notices />
          <Recommendation />
          <RouteCards />
          <CheckpointList />
          <StormPicker />
        </div>
      </aside>
      <main className="relative h-[58vh] shrink-0 md:h-full md:flex-1">
        <MapView />
        <MapStatus />
        <TimeBar />
      </main>
    </div>
  )
}
