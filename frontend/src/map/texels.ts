import type { HeatmapMsg } from '../api/types'
import type { Layer } from '../state/store'

const decoded = new WeakMap<HeatmapMsg, Partial<Record<Layer | 'mask', Uint8Array>>>()

function layerBytes(msg: HeatmapMsg, name: Layer | 'mask') {
  const cache = decoded.get(msg) ?? {}
  decoded.set(msg, cache)
  return (cache[name] ??= Uint8Array.from(atob(msg.layers[name]), (c) => c.charCodeAt(0)))
}

/** Packs one weather layer and the corridor mask into RGBA texels for a 3D texture. */
export function buildTexels(msg: HeatmapMsg, layer: Layer) {
  const values = layerBytes(msg, layer)
  const mask = layerBytes(msg, 'mask')
  const texels = new Uint8Array(values.length * 4)
  for (let i = 0; i < values.length; i++) {
    const known = mask[i] === 255
    texels[i * 4] = known ? values[i] : 0
    texels[i * 4 + 1] = known ? 255 : 0
    texels[i * 4 + 2] = mask[i] === 128 ? 255 : 0
    texels[i * 4 + 3] = 255
  }
  return texels
}
