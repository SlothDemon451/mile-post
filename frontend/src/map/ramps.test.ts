import { describe, expect, it } from 'vitest'
import { onBasemap } from './ramps'

describe('onBasemap', () => {
  it('shows a see-through colour as it looks over the light map', () => {
    expect(onBasemap([1, 0, 0, 1])).toBe('rgb(255, 0, 0)')
    expect(onBasemap([1, 0, 0, 0])).toBe('rgb(242, 243, 240)')
    expect(onBasemap([0, 0, 0, 0.5])).toBe('rgb(121, 122, 120)')
  })
})
