import { z } from 'zod'

export const levelSchema = z
  .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
  .nullable()

export const placeSchema = z.object({
  label: z.string(),
  lat: z.number(),
  lon: z.number(),
})

const routeSchema = z.object({
  id: z.string(),
  label: z.string(),
  roads: z.array(z.string()),
  distance_mi: z.number(),
  duration_s: z.number(),
  arrival_utc: z.string(),
  polyline: z.string(),
  timeline: z.array(z.tuple([z.number(), z.number()])),
})

export const routesMsgSchema = z.object({
  type: z.literal('routes'),
  mode: z.enum(['live', 'replay']),
  departure_utc: z.string(),
  origin_tz: z.string(),
  spacing_mi: z.number(),
  notices: z.array(z.string()),
  routes: z.array(routeSchema),
})

const checkpointSchema = z.object({
  mile: z.number(),
  lat: z.number(),
  lon: z.number(),
  eta_utc: z.string(),
  tz: z.string(),
  wind_mph: z.number().nullable(),
  gust_mph: z.number().nullable(),
  rain_in_hr: z.number().nullable(),
  snow_in_hr: z.number().nullable(),
  level: levelSchema,
  factors: z.array(z.string()),
  stretch_mi: z.tuple([z.number(), z.number()]),
})

const metricsSchema = z.object({
  distance_mi: z.number(),
  duration_s: z.number(),
  miles_by_level: z.object({
    low: z.number(),
    moderate: z.number(),
    high: z.number(),
    severe: z.number(),
    no_travel: z.number(),
  }),
  unknown_miles: z.number(),
  average_risk: z.number().nullable(),
  worst_level: levelSchema,
  first_no_travel_mi: z.number().nullable(),
  first_no_travel_eta_utc: z.string().nullable(),
})

const recommendationSchema = z.object({
  route_id: z.string(),
  criterion: z.string(),
  runner_up_id: z.string().nullable(),
  winner_value: z.number().nullable(),
  runner_up_value: z.number().nullable(),
  extra_minutes_vs_fastest: z.number(),
  all_no_travel: z.boolean(),
  incomplete_forecast: z.boolean(),
  reason: z.string(),
})

export const assessmentMsgSchema = z.object({
  type: z.literal('assessment'),
  routes: z.array(
    z.object({ id: z.string(), checkpoints: z.array(checkpointSchema), metrics: metricsSchema }),
  ),
  recommendation: recommendationSchema,
})

export const heatmapMsgSchema = z.object({
  type: z.literal('heatmap'),
  west: z.number(),
  south: z.number(),
  step_deg: z.number(),
  cols: z.number().int(),
  rows: z.number().int(),
  start_utc: z.string(),
  frames: z.number().int(),
  layers: z.object({
    risk: z.string(),
    wind: z.string(),
    rain: z.string(),
    snow: z.string(),
    mask: z.string(),
  }),
})

export const errorMsgSchema = z.object({
  type: z.literal('error'),
  stage: z.enum(['routes', 'assessment', 'heatmap']),
  code: z.string(),
  message: z.string(),
})

export const planMessageSchema = z.discriminatedUnion('type', [
  routesMsgSchema,
  assessmentMsgSchema,
  heatmapMsgSchema,
  errorMsgSchema,
  z.object({ type: z.literal('done') }),
])

export const scenarioSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  request: z.object({
    origin: placeSchema,
    destination: placeSchema,
    departure_local: z.string(),
    load_lb: z.number(),
    spacing_mi: z.union([z.literal(10), z.literal(25), z.literal(50)]),
    mode: z.literal('replay'),
  }),
})

export type Level = z.infer<typeof levelSchema>
export type Place = z.infer<typeof placeSchema>
export type RoutesMsg = z.infer<typeof routesMsgSchema>
export type Route = RoutesMsg['routes'][number]
export type AssessmentMsg = z.infer<typeof assessmentMsgSchema>
export type RouteAssessment = AssessmentMsg['routes'][number]
export type Checkpoint = RouteAssessment['checkpoints'][number]
export type Recommendation = AssessmentMsg['recommendation']
export type HeatmapMsg = z.infer<typeof heatmapMsgSchema>
export type ErrorMsg = z.infer<typeof errorMsgSchema>
export type PlanMessage = z.infer<typeof planMessageSchema>
export type Scenario = z.infer<typeof scenarioSchema>
export type PlanRequest = Scenario['request'] | (Omit<Scenario['request'], 'mode'> & { mode: 'live' })
export type Spacing = PlanRequest['spacing_mi']
