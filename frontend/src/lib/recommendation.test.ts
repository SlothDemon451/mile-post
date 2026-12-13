import { describe, expect, it } from 'vitest'
import type { AssessmentMsg } from '../api/types'
import { leastNoTravelId, recommendedId } from './recommendation'

const assessment = (allNoTravel: boolean) =>
  ({ recommendation: { route_id: 'A', all_no_travel: allNoTravel } }) as AssessmentMsg

describe('recommendedId', () => {
  it('names the recommended route', () => {
    expect(recommendedId(assessment(false))).toBe('A')
  })

  it('recommends nothing when every route hits No Travel', () => {
    expect(recommendedId(assessment(true))).toBeNull()
  })

  it('recommends nothing before the assessment arrives', () => {
    expect(recommendedId(null)).toBeNull()
  })
})

describe('leastNoTravelId', () => {
  it('names the route with the least No Travel only when every route has some', () => {
    expect(leastNoTravelId(assessment(true))).toBe('A')
    expect(leastNoTravelId(assessment(false))).toBeNull()
    expect(leastNoTravelId(null)).toBeNull()
  })
})
