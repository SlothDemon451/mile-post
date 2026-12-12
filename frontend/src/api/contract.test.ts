import { describe, expect, it } from 'vitest'
import sample from '../../../contracts/sample-plan.ndjson?raw'
import { planMessageSchema } from './types'

describe('shared contract', () => {
  it('parses every message in the sample plan from the backend', () => {
    const messages = sample
      .trim()
      .split('\n')
      .map((line) => planMessageSchema.parse(JSON.parse(line)))
    expect(messages.map((m) => m.type)).toEqual(['routes', 'assessment', 'heatmap', 'done'])
  })
})
