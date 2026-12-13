import { LEVELS } from '../lib/levels'
import type { Layer } from '../state/store'

export type Ramp = {
  /** Value at each colour stop, in the layer's unit. */
  stops: number[]
  /** Byte encoding used by the backend: byte = value * scale. */
  scale: number
  colors: [number, number, number, number][]
  unit: string
  /** Stops to label in the legend. */
  ticks: number[]
}

function rgba(hex: string, alpha: number): [number, number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha]
}

const [low, moderate, high, severe, noTravel] = LEVELS.map((l) => l.color)

/** Colour changes sit on the risk table's thresholds, so every layer reads the same way. */
function thresholds(base: string, values: number[], scale: number, unit: string): Ramp {
  return {
    stops: values,
    scale,
    unit,
    ticks: values.slice(2),
    colors: [
      rgba(base, 0),
      rgba(base, 0.22),
      rgba(moderate, 0.36),
      rgba(high, 0.5),
      rgba(severe, 0.6),
      rgba(noTravel, 0.7),
    ],
  }
}

export const RAMPS: Record<Layer, Ramp> = {
  risk: {
    stops: [0, 1, 2, 3, 4, 5],
    scale: 50,
    unit: '',
    ticks: [],
    colors: [rgba(low, 0), rgba(moderate, 0.36), rgba(high, 0.5), rgba(severe, 0.6), rgba(noTravel, 0.7), rgba(noTravel, 0.7)],
  },
  wind: thresholds('#5b6773', [0, 12, 25, 35, 45, 55], 3, 'mph'),
  rain: thresholds('#2f9e44', [0, 0.02, 0.1, 0.25, 0.5, 1], 120, 'in/hr'),
  snow: thresholds('#4dabf7', [0, 0.05, 0.5, 1, 2, 3], 60, 'in/hr'),
}

const BASEMAP = [242, 243, 240]

/** A ramp colour as it shows over the light basemap, for legends drawn on a dark background. */
export function onBasemap([r, g, b, a]: [number, number, number, number]) {
  const mix = (c: number, i: number) => Math.round(c * 255 * a + BASEMAP[i] * (1 - a))
  return `rgb(${mix(r, 0)}, ${mix(g, 1)}, ${mix(b, 2)})`
}
