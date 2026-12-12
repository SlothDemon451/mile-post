import math
from collections.abc import Sequence
from dataclasses import dataclass

from .risk import Level


@dataclass(frozen=True)
class RouteMetrics:
    route_id: str
    label: str
    miles_by_level: dict[Level, float]
    unknown_miles: float
    average_risk: float | None
    worst_level: Level | None
    duration_s: float
    distance_mi: float
    first_no_travel_mi: float | None


@dataclass(frozen=True)
class Recommendation:
    route_id: str
    criterion: str
    runner_up_id: str | None
    winner_value: float | None
    runner_up_value: float | None
    extra_minutes_vs_fastest: int
    all_no_travel: bool
    incomplete_forecast: bool
    reason: str


def route_metrics(
    route_id: str,
    label: str,
    stretches: Sequence[tuple[float, Level | None]],
    duration_s: float,
    distance_mi: float,
) -> RouteMetrics:
    miles_by_level = dict.fromkeys(Level, 0.0)
    unknown = 0.0
    weighted = 0.0
    first_no_travel = None
    mile = 0.0
    for miles, level in stretches:
        if level is None:
            unknown += miles
        else:
            miles_by_level[level] += miles
            weighted += miles * level
            if level == Level.NO_TRAVEL and first_no_travel is None:
                first_no_travel = mile
        mile += miles

    known = sum(miles_by_level.values())
    levels = [level for _, level in stretches if level is not None]
    return RouteMetrics(
        route_id=route_id,
        label=label,
        miles_by_level=miles_by_level,
        unknown_miles=unknown,
        average_risk=weighted / known if known > 0 else None,
        worst_level=max(levels) if levels else None,
        duration_s=duration_s,
        distance_mi=distance_mi,
        first_no_travel_mi=first_no_travel,
    )


# Rounding only removes floating-point noise; there are no tie margins.
CRITERIA = (
    ("forecast_complete", lambda m: round(m.unknown_miles, 2) > 0),
    ("no_travel_miles", lambda m: round(m.miles_by_level[Level.NO_TRAVEL], 2)),
    ("severe_miles", lambda m: round(m.miles_by_level[Level.SEVERE], 2)),
    ("high_miles", lambda m: round(m.miles_by_level[Level.HIGH], 2)),
    ("average_risk", lambda m: math.inf if m.average_risk is None else round(m.average_risk, 6)),
    ("duration", lambda m: round(m.duration_s)),
)


def ranking_key(m: RouteMetrics) -> tuple:
    return tuple(key(m) for _, key in CRITERIA)


def format_duration(seconds: float) -> str:
    hours, minutes = divmod(round(seconds / 60), 60)
    return f"{hours}h {minutes}m" if hours else f"{minutes}m"


def _value(criterion: str, m: RouteMetrics) -> float | None:
    match criterion:
        case "forecast_complete":
            return m.unknown_miles
        case "no_travel_miles":
            return m.miles_by_level[Level.NO_TRAVEL]
        case "severe_miles":
            return m.miles_by_level[Level.SEVERE]
        case "high_miles":
            return m.miles_by_level[Level.HIGH]
        case "average_risk":
            return m.average_risk
        case "duration":
            return m.duration_s
    return None


def _reason(criterion: str, winner: RouteMetrics, runner_up: RouteMetrics | None) -> str:
    if runner_up is None:
        return "Only one route was found."
    other = runner_up.label
    w, r = _value(criterion, winner), _value(criterion, runner_up)
    match criterion:
        case "forecast_complete":
            return f"Complete forecast, unlike {other}."
        case "no_travel_miles":
            return f"Fewest No Travel miles: {w:.1f} mi vs {r:.1f} mi on {other}."
        case "severe_miles":
            return f"Fewest Severe miles: {w:.1f} mi vs {r:.1f} mi on {other}."
        case "high_miles":
            return f"Fewest High miles: {w:.1f} mi vs {r:.1f} mi on {other}."
        case "average_risk":
            return f"Lowest average risk: {w:.2f} vs {r:.2f} on {other}."
        case "duration":
            return f"Same risk as {other} and faster: {format_duration(w)} vs {format_duration(r)}."
    return "All routes rate the same."


def recommend(metrics: Sequence[RouteMetrics]) -> Recommendation:
    ranked = sorted(metrics, key=ranking_key)
    winner = ranked[0]
    runner_up = ranked[1] if len(ranked) > 1 else None

    if runner_up is None:
        criterion = "only_route"
    else:
        winner_key, runner_key = ranking_key(winner), ranking_key(runner_up)
        criterion = next(
            (
                name
                for (name, _), a, b in zip(CRITERIA, winner_key, runner_key, strict=True)
                if a != b
            ),
            "tie",
        )

    extra = round((winner.duration_s - min(m.duration_s for m in metrics)) / 60)
    reason = _reason(criterion, winner, runner_up)
    if extra > 0:
        reason += f" Takes {extra} min longer than the fastest route."

    return Recommendation(
        route_id=winner.route_id,
        criterion=criterion,
        runner_up_id=runner_up.route_id if runner_up else None,
        winner_value=_value(criterion, winner),
        runner_up_value=_value(criterion, runner_up) if runner_up else None,
        extra_minutes_vs_fastest=extra,
        all_no_travel=all(m.miles_by_level[Level.NO_TRAVEL] > 0 for m in metrics),
        incomplete_forecast=winner.unknown_miles > 0,
        reason=reason,
    )
