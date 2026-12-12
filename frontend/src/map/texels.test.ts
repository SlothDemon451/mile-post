import { describe, expect, it } from 'vitest'
import type { HeatmapMsg } from '../api/types'
import { buildTexels } from './texels'

const base64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes))

function heatmap(values: number[], mask: number[]): HeatmapMsg {
  const layer = base64(values)
  return {
    type: 'heatmap',
    west: -100,
    south: 40,
    step_deg: 0.1,
    cols: values.length,
    rows: 1,
    start_utc: '2026-12-14T00:00:00Z',
    frames: 1,
    layers: { risk: layer, wind: layer, rain: layer, snow: layer, mask: base64(mask) },
  }
}

describe('buildTexels', () => {
  it('packs forecast cells, cells without a forecast and cells outside the corridor', () => {
    const texels = buildTexels(heatmap([120, 99, 77], [255, 128, 0]), 'wind')
    expect(Array.from(texels)).toEqual([120, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 255])
  })
})
