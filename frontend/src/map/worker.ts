import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

// Let Vite bundle MapLibre's worker so it loads the same way in dev and in the build.
setWorkerUrl(workerUrl)
