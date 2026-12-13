# Milepost

**Live:** https://84-247-170-233.sslip.io

Weather-aware truck routing. Enter an origin, a destination, a departure time and a load weight. Milepost gets three truck routes, checks the forecast for the hour the truck will actually reach each part of each route, rates the risk with the assessment's table and recommends one route. The map shows every route coloured by risk, a weather layer for the next 48 hours, and trucks that move along their routes as you drag the time slider.

Live weather is often calm, so the app also replays three past storms with the forecast archived on the day: wind on I-80 in Wyoming, lake-effect snow near Buffalo and Hurricane Milton.

**Stack:** Django 5.2 and Django REST Framework, React 19 with TypeScript and Vite, MapLibre GL with a custom WebGL2 layer, TomTom truck routing and search, Open-Meteo forecasts, OpenFreeMap tiles.

## Running it

You need Python 3.13, Node 22 and a TomTom API key (free at developer.tomtom.com). Open-Meteo and OpenFreeMap need no key.

```bash
cp .env.example .env          # then set TOMTOM_API_KEY

cd backend
python -m venv .venv
.venv/bin/pip install -r requirements-dev.txt     # Windows: .venv\Scripts\pip
.venv/bin/python manage.py runserver
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173, proxies /api to port 8000
```

Tests and checks:

```bash
cd backend && pytest && ruff check . && ruff format --check .
cd frontend && npm test && npm run lint && npm run build
```

CI runs the same commands on every push.

## Deployment

Production is one Docker image. Django serves the React build through WhiteNoise, so the app and the API share an origin, and Caddy sits in front for HTTPS. On a server with Docker and the repo cloned:

```bash
cp .env.example .env          # set TOMTOM_API_KEY, DJANGO_SECRET_KEY and SITE_HOST
docker compose up -d --build
```

Caddy gets a certificate for `SITE_HOST` on first start. Without a domain, [sslip.io](https://sslip.io) provides one: `203-0-113-5.sslip.io` resolves to `203.0.113.5`. Gunicorn runs one process with eight threads, so every request shares the in-memory cache and the rate limits.

The live server already runs nginx for other sites, so there the app is published on `127.0.0.1:8000` instead of starting Caddy, and nginx proxies to it with buffering off. [deploy/nginx.conf](deploy/nginx.conf) has that config.

## How a plan is built

`POST /api/plans` streams newline-delimited JSON, one message per stage, so the routes appear before the weather is ready:

1. **routes**: TomTom truck routing with the truck's gross weight and size, the departure time and two alternatives. If TomTom returns fewer than three distinct routes, the backend asks for detours through via points on either side of the trip and keeps those that are at most 1.5 times the fastest and share under 80% of their length with a route it already has.
2. **assessment**: checkpoints every 10, 25 or 50 miles. Each one gets the forecast for the truck's arrival time at that point, a risk level and the stretch of road it stands for. Then the ranking and the recommendation.
3. **heatmap**: a grid over the area within 50 km of any route, with 49 hourly frames from departure.
4. **done**, or **error** naming the stage that failed. Routes and the assessment stay on screen if only the heatmap fails.

Each message is gzipped and flushed on its own. Django's gzip middleware would hold small messages back until the end.

Forecast points are snapped to a 0.05° lattice and shared between routes and between the checkpoints and the heatmap, so a plan needs only two Open-Meteo requests, sent at the same time: one for the checkpoints and one for the rest of the heatmap grid. Results are cached for 30 minutes, and archived forecasts for a week.

Other endpoints: `GET /api/places?q=` (US place search), `GET /api/scenarios` (storm presets), `GET /api/scenarios/<id>/plan` (a preset's plan stream) and `GET /api/health`.

## Risk rules

The table from the brief, applied to each checkpoint. The overall level is the worst of wind, rain and snow.

| Level | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
| --- | --- | --- | --- |
| Low | under 25 | under 0.10 | under 0.5 |
| Moderate | 25 to under 35 | 0.10 to under 0.25 | 0.5 to under 1.0 |
| High | 35 to under 45 | 0.25 to under 0.50 | 1.0 to under 2.0 |
| Severe | 45 to under 55 | 0.50 to 1.00 | 2.0 to 3.0 |
| No Travel | 55 and over | over 1.00 | over 3.0 |

Load rules: 45 to 54 mph with more than 30,000 lb is No Travel, and 35 to 44 mph with more than 40,000 lb is Severe. 55 mph and over is No Travel at any load.

Where the brief left room for interpretation:

- **Band edges.** "25–34" is read as 25 up to but not including 35, so 34.6 mph is Moderate, not a gap. A value exactly on an edge goes to the higher band, except the open "> 1.00" and "> 3.0" No Travel edges, which the brief states as strict.
- **Wind is sustained wind** at 10 m. Gusts are shown next to it but do not change the level, because the table does not mention them.
- **Rain includes showers.** Open-Meteo reports convective showers separately from rain, and thunderstorm rain would otherwise be missed.
- **Which forecast hour.** Wind is interpolated between the two hourly values around the arrival time. Rain and snow are hourly totals, so the checkpoint uses the total for the hour the truck is driving through.
- **Precision.** Values are rated at the forecast's own precision, 0.1 mph and 0.001 in/hr, which is also what the app shows. Wind is shown rounded down to whole mph, so a number on screen never reads as a different band from its colour.
- **No forecast is never Low.** A checkpoint without data is marked Unknown and shown in grey. Routes with unknown miles rank after routes with a complete forecast.
- **Departure time** is the wall-clock time at the origin, whatever the browser's time zone. The form starts at the next full hour there, and a time skipped or repeated by a daylight-saving change is rejected with a message.
- **Load weight** in the risk rules is the cargo entered. TomTom needs the gross weight, so routing uses the cargo plus a typical 35,000 lb tractor-trailer.

## Recommendation

Routes are compared on these keys in order. The first key that differs decides, and the reason shown says which one it was.

1. Complete forecast before incomplete
2. Fewest No Travel miles
3. Fewest Severe miles
4. Fewest High miles
5. Lowest average risk (levels 0 to 4, weighted by miles)
6. Shortest travel time

No Travel comes first because a route that crosses a No Travel stretch should never win on Severe miles. There are no tie margins: rounding only removes floating-point noise. If every route has a No Travel stretch, the app shows a red "Do not depart" sign instead. It names the route with the fewest No Travel miles and the mile and time its No Travel starts.

## The weather map

The heatmap is one MapLibre custom layer: a single rectangle and a WebGL2 3D texture holding every grid cell for all 49 hours. Moving the slider changes one number sent to the GPU, so it costs no network requests and about 0.04 ms of main-thread work. The GPU blends between neighbouring cells with a Catmull-Rom spline and between neighbouring hours linearly, which is why it looks like radar rather than squares. [docs/heatmap.md](docs/heatmap.md) explains the encoding and the shader.

The layer switch shows the overall risk or the raw wind, rain or snow, with colour changes placed on the table's thresholds.

## Storm replay

Each preset is an ordinary plan request in `replay` mode. The weather comes from Open-Meteo's archive of past forecasts at the original date and time. Routing uses the same weekday and time in a coming week, because TomTom cannot route in the past. Any trip in the form works the same way: a departure more than two days back plans as a replay.

The archive never changes, so the presets are planned once and saved in `backend/planner/recordings/`. Opening a preset streams the saved plan without calling TomTom or Open-Meteo, so the demos load at once and don't use the weather budget. `python manage.py record_scenarios` plans them again. A preset without a recording is planned live.

| Preset | What it shows |
| --- | --- |
| Wyoming wind on I-80, May 6, 2024 | 48 mph winds and 73 mph gusts near Arlington. With a 38,000 lb load, I-80 is No Travel there. The route on US-40 and US-191 stays at Moderate or lower and is recommended, though it takes 95 minutes longer. |
| Lake-effect snow near Buffalo, Nov 18, 2022 | Over an inch of snow an hour on I-90. The southern route on I-86 and I-390 is recommended even though it takes longer. |
| Hurricane Milton, Oct 9, 2024 | Rain over 1 in/hr at Tampa at departure on every route, so the app says not to depart. |

## Performance

Measured locally:

| | Time |
| --- | --- |
| Slider move or a frame of playback | about 0.04 ms of main-thread work, no network |
| Repeat plan, routes and weather cached | 0.7 s for all four messages |
| New plan, Kansas City to Atlanta (800 miles) | routes at 4.5 s, assessment 5.4 s, heatmap 6.0 s |

Most of the time on a new plan is TomTom computing truck routes with alternatives.

## Limits

- **Weather budget.** Open-Meteo's free tier allows 600 calls a minute, and each location counts as a call. A plan uses at most 450, so one server can take about one new trip a minute. Repeated trips come from the cache, and the storm presets from their recordings. When the budget runs out, the routes still arrive and the panel says how many seconds to wait before planning again. If only the heatmap is over budget, the assessment still arrives without the weather map.
- **US only**, departures up to 7 days ahead. Replays need a date from 2022 on and at least 3 days in the past.
- Hazardous material restrictions and live road closures are not modelled. The weather is a forecast, not an observation.

## Project layout

```
backend/planner/domain      risk rules, forecast lookup, geometry, checkpoints, ranking, heatmap grid
backend/planner/providers   TomTom and Open-Meteo clients, call limiter, test fakes
backend/planner/services    the plan pipeline, detours, time zones, storm presets
backend/planner/api         views and request validation
frontend/src/api            API client, zod schemas, NDJSON reader
frontend/src/state          app store, and the slider clock kept outside React
frontend/src/map            MapLibre view, GPU heatmap layer, map features
frontend/src/components     form and results panel
contracts/                  a sample plan stream checked by both test suites
```

The domain code is plain functions with no Django or network access, which is where most of the tests are. `contracts/sample-plan.ndjson` is written by a backend test and parsed by the frontend's schemas, so a change to the API format fails one of the two test suites. To regenerate it, run `UPDATE_CONTRACT=1 pytest`.
