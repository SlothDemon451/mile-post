export const MAX_HOUR = 48

type Listener = (hour: number) => void

let hour = 0
const listeners = new Set<Listener>()

/** Slider position in hours after departure. Kept outside React so scrubbing never re-renders. */
export const clock = {
  get: () => hour,
  set(next: number) {
    hour = Math.min(Math.max(next, 0), MAX_HOUR)
    listeners.forEach((listener) => listener(hour))
  },
  subscribe(listener: Listener) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}
