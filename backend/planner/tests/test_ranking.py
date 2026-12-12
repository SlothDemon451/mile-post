import pytest

from planner.domain.ranking import RouteMetrics, format_duration, recommend, route_metrics
from planner.domain.risk import Level

L, M, H, S, NT = Level.LOW, Level.MODERATE, Level.HIGH, Level.SEVERE, Level.NO_TRAVEL


def metrics(route_id, *, nt=0.0, severe=0.0, high=0.0, avg=0.5, duration=36_000, unknown=0.0):
    return RouteMetrics(
        route_id=route_id,
        label=f"Route {route_id}",
        miles_by_level={L: 100.0, M: 0.0, H: high, S: severe, NT: nt},
        unknown_miles=unknown,
        average_risk=avg,
        worst_level=L,
        duration_s=duration,
        distance_mi=500.0,
        first_no_travel_mi=None,
    )


def test_route_metrics_weights_by_distance():
    m = route_metrics("A", "Route A", [(10.0, L), (30.0, H), (10.0, None)], 3600, 50.0)
    assert m.miles_by_level[H] == 30.0
    assert m.unknown_miles == 10.0
    assert m.average_risk == pytest.approx(60 / 40)
    assert m.worst_level == H


def test_route_metrics_finds_first_no_travel_mile():
    m = route_metrics("A", "Route A", [(12.5, L), (25.0, NT), (12.5, NT)], 3600, 50.0)
    assert m.first_no_travel_mi == 12.5


def test_route_metrics_all_unknown_has_no_average():
    m = route_metrics("A", "Route A", [(10.0, None)], 600, 10.0)
    assert m.average_risk is None
    assert m.worst_level is None


@pytest.mark.parametrize(
    ("a", "b", "criterion"),
    [
        (metrics("A", nt=1.0), metrics("B", nt=2.0), "no_travel_miles"),
        (metrics("A", severe=5.0), metrics("B", severe=6.0), "severe_miles"),
        (metrics("A", high=5.0), metrics("B", high=6.0), "high_miles"),
        (metrics("A", avg=0.4), metrics("B", avg=0.5), "average_risk"),
        (metrics("A", duration=100), metrics("B", duration=200), "duration"),
    ],
)
def test_each_criterion_decides_when_earlier_ones_tie(a, b, criterion):
    rec = recommend([b, a])
    assert rec.route_id == "A"
    assert rec.criterion == criterion
    assert rec.runner_up_id == "B"


def test_no_travel_outranks_severe():
    rec = recommend([metrics("A", nt=1.0), metrics("B", severe=50.0)])
    assert rec.route_id == "B"
    assert rec.criterion == "no_travel_miles"


def test_severe_outranks_travel_time():
    rec = recommend([metrics("A", severe=0.5, duration=100), metrics("B", duration=9_000)])
    assert rec.route_id == "B"
    assert rec.extra_minutes_vs_fastest == 148


def test_all_routes_no_travel_still_recommends_the_least_bad():
    rec = recommend([metrics("A", nt=30.0), metrics("B", nt=10.0)])
    assert rec.route_id == "B"
    assert rec.all_no_travel is True


def test_float_noise_is_not_a_difference():
    rec = recommend([metrics("A", severe=12.000000001, duration=200), metrics("B", severe=12.0)])
    assert rec.route_id == "A"
    assert rec.criterion == "duration"


def test_complete_forecast_beats_any_severity():
    rec = recommend([metrics("A", unknown=1.0), metrics("B", severe=100.0)])
    assert rec.route_id == "B"
    assert rec.criterion == "forecast_complete"
    assert rec.incomplete_forecast is False


def test_incomplete_everywhere_ranks_on_known_miles_and_flags_it():
    rec = recommend([metrics("A", unknown=5.0, severe=3.0), metrics("B", unknown=1.0)])
    assert rec.route_id == "B"
    assert rec.incomplete_forecast is True


def test_single_route():
    rec = recommend([metrics("A")])
    assert rec.criterion == "only_route"
    assert rec.reason == "Only one route was found."


def test_identical_routes_tie():
    rec = recommend([metrics("A"), metrics("B")])
    assert rec.criterion == "tie"
    assert rec.reason == "All routes rate the same."


@pytest.mark.parametrize(
    ("routes", "reason"),
    [
        (
            [metrics("A", severe=12.0, duration=100), metrics("B", duration=2_500)],
            "Fewest Severe miles: 0.0 mi vs 12.0 mi on Route A."
            " Takes 40 min longer than the fastest route.",
        ),
        (
            [metrics("A", nt=3.26), metrics("B")],
            "Fewest No Travel miles: 0.0 mi vs 3.3 mi on Route A.",
        ),
        (
            [metrics("A", high=4.0), metrics("B", high=1.0)],
            "Fewest High miles: 1.0 mi vs 4.0 mi on Route A.",
        ),
        (
            [metrics("A", avg=1.456), metrics("B", avg=1.2)],
            "Lowest average risk: 1.20 vs 1.46 on Route A.",
        ),
        (
            [metrics("A", duration=60_000), metrics("B", duration=56_400)],
            "Same risk as Route A and faster: 15h 40m vs 16h 40m.",
        ),
        (
            [metrics("A", unknown=2.0), metrics("B")],
            "Complete forecast, unlike Route A.",
        ),
    ],
)
def test_reason_copy(routes, reason):
    assert recommend(routes).reason == reason


def test_format_duration():
    assert format_duration(56_400) == "15h 40m"
    assert format_duration(2_400) == "40m"
