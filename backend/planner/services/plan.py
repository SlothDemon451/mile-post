import logging
import math
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

import polyline

from planner.domain.checkpoints import Stretch, place_checkpoints
from planner.domain.forecast import HourlySeries, conditions_at
from planner.domain.geometry import MILE_M, LatLon, cumulative_m, point_at
from planner.domain.heatmap import FRAMES, Grid, build_grid, encode_layers
from planner.domain.lattice import snap
from planner.domain.ranking import RouteMetrics, recommend, route_metrics
from planner.domain.risk import Conditions, Level, classify
from planner.providers.common import ProviderError
from planner.providers.openmeteo import WeatherBusy
from planner.providers.tomtom import Place, RawRoute

from .routes import find_routes
from .timezones import resolve_departure, tz_name

log = logging.getLogger(__name__)

TARE_LB = 35_000
LB_TO_KG = 0.45359237
FEDERAL_LIMIT_LB = 80_000
MAX_ROUTE_MI = 3_000
PLAN_BUDGET = 450
HEATMAP_CELLS = (150, 300)
CHECKPOINT_BUDGET = PLAN_BUDGET - HEATMAP_CELLS[0]
SPACINGS = (10, 25, 50)
DISPLAY_POINTS = 2_000
TIMELINE_POINTS = 400
HOUR = timedelta(hours=1)


@dataclass(frozen=True)
class PlanInput:
    origin: Place
    destination: Place
    departure_local: datetime
    load_lb: int
    spacing_mi: int
    mode: Literal["live", "replay"] = "live"


@dataclass
class _Route:
    id: str
    raw: RawRoute
    geometry_m: list[float]
    stretches: list[Stretch]

    @property
    def label(self) -> str:
        return f"Route {self.id}"

    def position(self, distance_m: float) -> LatLon:
        scale = self.geometry_m[-1] / self.raw.length_m if self.raw.length_m else 0
        return point_at(self.raw.points, self.geometry_m, distance_m * scale)


def run_plan(inp: PlanInput, tomtom, weather, now: datetime) -> Iterator[dict]:
    """Yields the plan stages in order: routes, assessment, heatmap, done (or an error)."""
    stage = "routes"
    try:
        departure = resolve_departure(inp.origin.point, inp.departure_local)
        routes, notices = _find_routes(inp, tomtom, departure, now)
        spacing, spacing_notice = _place_checkpoints(routes, inp.spacing_mi)
        if spacing_notice:
            notices.append(spacing_notice)
        yield _routes_message(inp, routes, departure, spacing, notices)

        stage = "assessment"
        checkpoint_points = {snap(r.position(s.at_m)) for r in routes for s in r.stretches}
        max_cells = min(
            HEATMAP_CELLS[1], max(HEATMAP_CELLS[0], PLAN_BUDGET - len(checkpoint_points))
        )
        grid = build_grid([r.raw.points for r in routes], max_cells)
        heatmap_points = {snap(c) for c in grid.cells} - checkpoint_points

        start = _floor_hour(departure)
        last_arrival = departure + timedelta(seconds=max(r.raw.duration_s for r in routes))
        end = max(start + FRAMES * HOUR, _floor_hour(last_arrival) + 2 * HOUR)

        with ThreadPoolExecutor(max_workers=2) as pool:
            checkpoint_weather = pool.submit(weather.fetch, sorted(checkpoint_points), start, end)
            heatmap_weather = pool.submit(weather.fetch, sorted(heatmap_points), start, end)
            series = checkpoint_weather.result()
            yield _assessment_message(routes, departure, series, inp.load_lb)

            stage = "heatmap"
            series = series | heatmap_weather.result()
            yield _heatmap_message(grid, departure, series, inp.load_lb)

        yield {"type": "done"}
    except WeatherBusy as busy:
        message = f"The weather service is busy. Try again in {busy.retry_after} seconds."
        yield _error(stage, "WEATHER_BUSY", message)
    except ProviderError as error:
        yield _error(stage, error.code, error.message)
    except Exception:
        log.exception("Plan failed during %s", stage)
        yield _error(stage, "INTERNAL", "Something went wrong. Please try again.")


def _find_routes(
    inp: PlanInput, tomtom, departure: datetime, now: datetime
) -> tuple[list[_Route], list[str]]:
    gross_lb = TARE_LB + inp.load_lb
    raw, notices = find_routes(
        tomtom,
        inp.origin.point,
        inp.destination.point,
        _routing_time(inp, departure, now),
        gross_lb * LB_TO_KG,
    )
    raw = [r for r in raw if r.length_m <= MAX_ROUTE_MI * MILE_M]
    if not raw:
        raise ProviderError("TOO_LONG", f"Trips over {MAX_ROUTE_MI:,} miles aren't supported.")
    if gross_lb > FEDERAL_LIMIT_LB:
        notices.append(
            f"Gross weight is about {gross_lb:,} lb with a typical {TARE_LB:,} lb tractor-trailer,"
            f" over the {FEDERAL_LIMIT_LB:,} lb federal limit."
        )
    routes = [_Route(id, r, cumulative_m(r.points), []) for id, r in zip("ABC", raw, strict=False)]
    return routes, notices


def _routing_time(inp: PlanInput, departure: datetime, now: datetime) -> datetime:
    """TomTom only routes from now on; replays use the same weekday and time in a future week."""
    if inp.mode == "live":
        return max(departure, now)
    weeks = max(0, math.ceil((now + HOUR - departure) / timedelta(weeks=1)))
    return departure + timedelta(weeks=weeks)


def _place_checkpoints(routes: list[_Route], requested_mi: int) -> tuple[int, str | None]:
    needed = None
    for spacing in (s for s in SPACINGS if s >= requested_mi):
        for route in routes:
            route.stretches = place_checkpoints(route.raw.length_m, spacing * MILE_M)
        points = {snap(r.position(s.at_m)) for r in routes for s in r.stretches}
        if needed is None:
            needed = len(points)
        if len(points) <= CHECKPOINT_BUDGET or spacing == SPACINGS[-1]:
            break

    if spacing == requested_mi:
        return spacing, None
    return spacing, (
        f"{requested_mi}-mile spacing needs {needed} forecast points for this trip, more than the"
        f" free weather service allows at once. Using {spacing} miles."
    )


def _routes_message(
    inp: PlanInput, routes: list[_Route], departure: datetime, spacing: int, notices: list[str]
) -> dict:
    return {
        "type": "routes",
        "mode": inp.mode,
        "departure_utc": _iso(departure),
        "origin_tz": tz_name(inp.origin.point),
        "spacing_mi": spacing,
        "notices": notices,
        "routes": [
            {
                "id": r.id,
                "label": r.label,
                "roads": list(r.raw.roads),
                "distance_mi": round(r.raw.length_m / MILE_M, 2),
                "duration_s": round(r.raw.duration_s),
                "arrival_utc": _iso(departure + timedelta(seconds=r.raw.duration_s)),
                "polyline": polyline.encode(_thin(r.raw.points, DISPLAY_POINTS), 5),
                "timeline": [
                    [round(d), round(s)]
                    for d, s in _thin(
                        list(zip(r.raw.timeline.distances_m, r.raw.timeline.seconds, strict=True)),
                        TIMELINE_POINTS,
                    )
                ],
            }
            for r in routes
        ],
    }


def _assessment_message(
    routes: list[_Route], departure: datetime, series: dict[LatLon, HourlySeries], load_lb: int
) -> dict:
    assessed = [_assess(r, departure, series, load_lb) for r in routes]
    recommendation = recommend([metrics for _, metrics in assessed])
    return {
        "type": "assessment",
        "routes": [
            {"id": r.id, "checkpoints": checkpoints, "metrics": _metrics_dict(m, checkpoints)}
            for r, (checkpoints, m) in zip(routes, assessed, strict=True)
        ],
        "recommendation": asdict(recommendation),
    }


def _assess(
    route: _Route, departure: datetime, series: dict[LatLon, HourlySeries], load_lb: int
) -> tuple[list[dict], RouteMetrics]:
    checkpoints, stretches = [], []
    for stretch in route.stretches:
        lat, lon = route.position(stretch.at_m)
        eta = departure + timedelta(seconds=route.raw.timeline.seconds_at(stretch.at_m))
        point_series = series.get(snap((lat, lon)))
        conditions = conditions_at(point_series, eta) if point_series else None
        rating = classify(conditions, load_lb) if conditions else None
        level = rating.level if rating else None
        stretches.append(((stretch.end_m - stretch.start_m) / MILE_M, level))
        checkpoints.append(
            {
                "mile": round(stretch.at_m / MILE_M, 2),
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "eta_utc": _iso(eta),
                "tz": tz_name((lat, lon)),
                **_weather_fields(conditions),
                "level": None if level is None else int(level),
                "factors": list(rating.factors) if rating else [],
                "stretch_mi": [
                    round(stretch.start_m / MILE_M, 2),
                    round(stretch.end_m / MILE_M, 2),
                ],
            }
        )

    metrics = route_metrics(
        route.id, route.label, stretches, route.raw.duration_s, route.raw.length_m / MILE_M
    )
    return checkpoints, metrics


def _weather_fields(c: Conditions | None) -> dict:
    if c is None:
        return dict.fromkeys(("wind_mph", "gust_mph", "rain_in_hr", "snow_in_hr"))
    return {
        "wind_mph": round(c.wind_mph, 1),
        "gust_mph": _round(c.gust_mph, 1),
        "rain_in_hr": round(c.rain_in_hr, 3),
        "snow_in_hr": round(c.snow_in_hr, 3),
    }


def _metrics_dict(m: RouteMetrics, checkpoints: list[dict]) -> dict:
    first_no_travel = next((c for c in checkpoints if c["level"] == Level.NO_TRAVEL), None)
    return {
        "distance_mi": round(m.distance_mi, 2),
        "duration_s": round(m.duration_s),
        "miles_by_level": {
            level.name.lower(): round(mi, 2) for level, mi in m.miles_by_level.items()
        },
        "unknown_miles": round(m.unknown_miles, 2),
        "average_risk": _round(m.average_risk, 3),
        "worst_level": None if m.worst_level is None else int(m.worst_level),
        "first_no_travel_mi": first_no_travel["mile"] if first_no_travel else None,
        "first_no_travel_eta_utc": first_no_travel["eta_utc"] if first_no_travel else None,
    }


def _heatmap_message(
    grid: Grid, departure: datetime, series: dict[LatLon, HourlySeries], load_lb: int
) -> dict:
    cell_series = [series.get(snap(c)) for c in grid.cells]
    frames = [
        [conditions_at(s, departure + h * HOUR) if s else None for s in cell_series]
        for h in range(FRAMES)
    ]
    return {
        "type": "heatmap",
        "west": grid.west,
        "south": grid.south,
        "step_deg": grid.step_deg,
        "cols": grid.cols,
        "rows": grid.rows,
        "start_utc": _iso(departure),
        "frames": FRAMES,
        "layers": encode_layers(grid, frames, load_lb),
    }


def _error(stage: str, code: str, message: str) -> dict:
    return {"type": "error", "stage": stage, "code": code, "message": message}


def _thin(items: list, limit: int) -> list:
    if len(items) <= limit:
        return list(items)
    step = math.ceil(len(items) / limit)
    return [*items[::step][: limit - 1], items[-1]]


def _round(value: float | None, digits: int) -> float | None:
    return None if value is None else round(value, digits)


def _floor_hour(moment: datetime) -> datetime:
    return moment.replace(minute=0, second=0, microsecond=0)


def _iso(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
