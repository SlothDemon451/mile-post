from datetime import UTC, datetime

from planner.domain.geometry import cumulative_m
from planner.domain.timeline import Timeline
from planner.providers.fakes import FakeTomTom
from planner.providers.tomtom import RawRoute
from planner.services.routes import find_routes

ORIGIN, DESTINATION = (40.0, -100.0), (40.0, -99.0)
DEPART = datetime(2026, 12, 14, 13, tzinfo=UTC)


def raw(points, seconds_per_m=0.04):
    length = cumulative_m(points)[-1]
    duration = length * seconds_per_m
    return RawRoute(tuple(points), length, duration, Timeline.from_marks([], length, duration))


def straight(start, end, n=50):
    return [
        (start[0] + (end[0] - start[0]) * i / n, start[1] + (end[1] - start[1]) * i / n)
        for i in range(n + 1)
    ]


def through(via, seconds_per_m=0.04):
    return raw(straight(ORIGIN, via)[:-1] + straight(via, DESTINATION), seconds_per_m)


BASE = raw(straight(ORIGIN, DESTINATION))


def test_three_routes_from_the_api_are_used_as_is():
    tomtom = FakeTomTom(lambda via: [BASE, through((40.2, -99.5)), through((39.8, -99.5))])
    routes, notices = find_routes(tomtom, ORIGIN, DESTINATION, DEPART, 30_000)
    assert len(routes) == 3
    assert notices == []
    assert len(tomtom.calls) == 1


def test_detours_fill_in_missing_routes():
    tomtom = FakeTomTom(lambda via: [through(via[0])] if via else [BASE])
    routes, notices = find_routes(tomtom, ORIGIN, DESTINATION, DEPART, 30_000)
    assert len(routes) == 3
    assert notices == []
    assert routes[0] is BASE
    assert [r.duration_s for r in routes] == sorted(r.duration_s for r in routes)


def test_overlapping_detours_are_rejected():
    tomtom = FakeTomTom(lambda via: [BASE])
    routes, notices = find_routes(tomtom, ORIGIN, DESTINATION, DEPART, 30_000)
    assert routes == [BASE]
    assert notices == ["Only 1 distinct truck route found for this trip."]


def test_much_slower_detours_are_rejected():
    tomtom = FakeTomTom(lambda via: [through(via[0], seconds_per_m=0.2)] if via else [BASE])
    routes, _ = find_routes(tomtom, ORIGIN, DESTINATION, DEPART, 30_000)
    assert routes == [BASE]


def test_detours_that_overlap_each_other_count_once():
    north = (40.1, -99.5)
    tomtom = FakeTomTom(lambda via: [through(north)] if via else [BASE])
    routes, notices = find_routes(tomtom, ORIGIN, DESTINATION, DEPART, 30_000)
    assert len(routes) == 2
    assert notices == ["Only 2 distinct truck routes found for this trip."]
