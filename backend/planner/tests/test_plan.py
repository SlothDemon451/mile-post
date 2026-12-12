from datetime import UTC, datetime

import pytest

from planner.domain.geometry import MILE_M
from planner.providers.common import ProviderError
from planner.providers.fakes import FakeTomTom, FakeWeather
from planner.providers.tomtom import Place
from planner.services.plan import PlanInput, run_plan
from planner.services.timezones import resolve_departure

from .helpers import CHICAGO, DENVER, calm, raw_route, straight

NOW = datetime(2026, 12, 13, 12, tzinfo=UTC)
ORIGIN = Place("A", 40.0, -100.0)
EAST_100MI = Place("B", 40.0, -98.1137)


def plan(tomtom, weather, spacing=25, load=20_000, origin=ORIGIN, destination=EAST_100MI):
    inp = PlanInput(origin, destination, datetime(2026, 12, 14, 6), load, spacing, "live")
    return list(run_plan(inp, tomtom, weather, NOW))


def one_route(origin=ORIGIN, destination=EAST_100MI, roads=("I-70",)):
    route = raw_route(
        straight((origin.lat, origin.lon), (destination.lat, destination.lon)), roads=roads
    )
    return FakeTomTom(lambda via: [route])


def test_stream_order():
    messages = plan(one_route(), FakeWeather(calm))
    assert [m["type"] for m in messages] == ["routes", "assessment", "heatmap", "done"]


def test_routes_message():
    routes = plan(one_route(), FakeWeather(calm))[0]
    assert routes["departure_utc"] == "2026-12-14T12:00:00Z"
    assert routes["origin_tz"] == "America/Chicago"
    assert routes["spacing_mi"] == 25
    first = routes["routes"][0]
    assert first["id"] == "A"
    assert first["label"] == "Route A"
    assert first["roads"] == ["I-70"]
    assert first["distance_mi"] == pytest.approx(100, abs=0.5)
    assert first["timeline"][-1][0] == pytest.approx(first["distance_mi"] * MILE_M, rel=1e-3)


def test_checkpoints_cover_the_route():
    assessment = plan(one_route(), FakeWeather(calm))[1]
    route = assessment["routes"][0]
    checkpoints = route["checkpoints"]
    assert [round(c["mile"]) for c in checkpoints] == [0, 25, 50, 75, 100]
    assert sum(b - a for a, b in (c["stretch_mi"] for c in checkpoints)) == pytest.approx(
        route["metrics"]["distance_mi"], abs=0.05
    )
    assert all(c["level"] == 0 for c in checkpoints)
    assert checkpoints[0]["tz"] == "America/Chicago"
    assert checkpoints[0]["eta_utc"] == "2026-12-14T12:00:00Z"
    assert assessment["recommendation"]["route_id"] == "A"


def test_eta_drives_the_lookup():
    def storm_from_hour_13(point, hour):
        return (60.0, 70.0, 0.0, 0.0) if hour >= 1 else (5.0, 8.0, 0.0, 0.0)

    checkpoints = plan(one_route(), FakeWeather(storm_from_hour_13))[1]["routes"][0]["checkpoints"]
    levels = [c["level"] for c in checkpoints]
    assert levels[0] == 0
    assert levels[-1] == 4


def test_load_rule_changes_level():
    windy = FakeWeather(lambda p, h: (47.0, 60.0, 0.0, 0.0))
    light = plan(one_route(), windy, load=20_000)[1]["routes"][0]["checkpoints"][0]
    heavy = plan(one_route(), windy, load=35_000)[1]["routes"][0]["checkpoints"][0]
    assert (light["level"], heavy["level"]) == (3, 4)
    assert heavy["factors"] == ["wind", "load"]


def test_missing_weather_is_unknown_not_low():
    checkpoints = plan(one_route(), FakeWeather(lambda p, h: (None, None, None, None)))[1]
    route = checkpoints["routes"][0]
    assert all(c["level"] is None for c in route["checkpoints"])
    assert route["metrics"]["unknown_miles"] == pytest.approx(route["metrics"]["distance_mi"])


def test_weather_failure_after_routes():
    error = ProviderError("WEATHER_UNAVAILABLE", "The weather service is unavailable.")
    messages = plan(one_route(), FakeWeather(calm, error=error))
    assert [m["type"] for m in messages] == ["routes", "error"]
    assert messages[1]["stage"] == "assessment"
    assert messages[1]["code"] == "WEATHER_UNAVAILABLE"


def test_routing_failure():
    def fail(via):
        raise ProviderError("NO_ROUTE_FOUND", "No truck route was found between those places.")

    messages = plan(FakeTomTom(fail), FakeWeather(calm))
    assert messages == [
        {
            "type": "error",
            "stage": "routes",
            "code": "NO_ROUTE_FOUND",
            "message": "No truck route was found between those places.",
        }
    ]


def test_long_trip_falls_back_to_25_miles():
    far = Place("Far", 40.0, -82.0)
    north = raw_route(straight((40.0, -120.0), (40.0, -82.0)))
    south = raw_route(
        straight((40.0, -120.0), (38.0, -100.0))[:-1] + straight((38.0, -100.0), (40.0, -82.0))
    )
    tomtom = FakeTomTom(lambda via: [north, south])
    routes = plan(
        tomtom, FakeWeather(calm), spacing=10, origin=Place("W", 40.0, -120.0), destination=far
    )[0]
    assert routes["spacing_mi"] == 25
    assert any(
        n.startswith("10-mile spacing needs") and n.endswith("Using 25 miles.")
        for n in routes["notices"]
    )


def test_heavy_load_notice():
    routes = plan(one_route(), FakeWeather(calm), load=50_000)[0]
    assert (
        "Gross weight is about 85,000 lb with a typical 35,000 lb tractor-trailer,"
        " over the 80,000 lb federal limit." in routes["notices"]
    )


def test_heatmap_message():
    heatmap = plan(one_route(), FakeWeather(calm))[2]
    assert heatmap["frames"] == 49
    assert heatmap["start_utc"] == "2026-12-14T12:00:00Z"
    assert set(heatmap["layers"]) == {"risk", "wind", "rain", "snow", "mask"}


def test_weather_calls_stay_in_budget():
    weather = FakeWeather(calm)
    plan(one_route(), weather, spacing=10)
    assert len(set(weather.requested)) <= 450


def test_denver_morning_is_utc_afternoon():
    assert resolve_departure(DENVER.point, datetime(2026, 12, 14, 6)) == datetime(
        2026, 12, 14, 13, tzinfo=UTC
    )


def test_chicago_summer_offset():
    assert resolve_departure(CHICAGO.point, datetime(2026, 7, 1, 6)) == datetime(
        2026, 7, 1, 11, tzinfo=UTC
    )


@pytest.mark.parametrize(
    ("local", "problem"),
    [(datetime(2027, 3, 14, 2, 30), "nonexistent"), (datetime(2026, 11, 1, 1, 30), "ambiguous")],
)
def test_dst_gaps_and_repeats_are_rejected(local, problem):
    with pytest.raises(ValueError, match=problem):
        resolve_departure(DENVER.point, local)


def test_first_no_travel_mile_and_time_come_from_the_same_checkpoint():
    def windy_east(point, hour):
        return (60.0, 70.0, 0.0, 0.0) if point[1] > -99.0 else (10.0, 15.0, 0.0, 0.0)

    route = plan(one_route(), FakeWeather(windy_east))[1]["routes"][0]
    first = next(c for c in route["checkpoints"] if c["level"] == 4)
    assert route["metrics"]["first_no_travel_mi"] == first["mile"] == 75
    assert route["metrics"]["first_no_travel_eta_utc"] == first["eta_utc"]
