import type { AssessmentMsg } from '../api/types'

type Assessment = AssessmentMsg | null | undefined

/** The route to take, or null when every route runs into No Travel. */
export function recommendedId(assessment: Assessment) {
  const rec = assessment?.recommendation
  return rec && !rec.all_no_travel ? rec.route_id : null
}

/** When every route runs into No Travel, the one with the least of it. */
export function leastNoTravelId(assessment: Assessment) {
  const rec = assessment?.recommendation
  return rec?.all_no_travel ? rec.route_id : null
}
