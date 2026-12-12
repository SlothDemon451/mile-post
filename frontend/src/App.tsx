import { CheckpointList } from './components/CheckpointList'
import { MapStatus } from './components/MapStatus'
import { Notices } from './components/Notices'
import { Recommendation } from './components/Recommendation'
import { RouteCards } from './components/RouteCards'
import { StormPicker } from './components/StormPicker'
import { TimeBar } from './components/TimeBar'
import { TripForm } from './components/TripForm'
import { MapView } from './map/MapView'

export default function App() {
  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      <aside className="min-h-0 flex-1 overflow-y-auto border-rule bg-white md:w-[420px] md:flex-none md:border-r">
        <div className="space-y-5 p-5">
          <header className="flex items-center gap-3">
            <img src="/favicon.svg" alt="" className="h-10 w-10" />
            <div>
              <h1 className="text-xl leading-tight font-extrabold">Milepost</h1>
              <p className="text-sm text-muted">Compare truck routes by the weather each one will drive through.</p>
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
      <main className="relative h-[52vh] shrink-0 md:h-full md:flex-1">
        <MapView />
        <MapStatus />
        <TimeBar />
      </main>
    </div>
  )
}
