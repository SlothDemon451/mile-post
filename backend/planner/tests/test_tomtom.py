import json
from datetime import UTC, datetime
from itertools import pairwise
from pathlib import Path

import httpx
import pytest

from planner.providers.common import CallLimiter, ProviderError
from planner.providers.tomtom import Place, TomTomClient, _main_roads

FIXTURES = Path(__file__).parent / "fixtures"
DEPART = datetime(2026, 12, 14, 13, tzinfo=UTC)


def client_returning(*responses, seen=None):
    queue = list(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        status, body = queue.pop(0) if len(queue) > 1 else queue[0]
        return httpx.Response(status, json=body)

    return TomTomClient("test-key", httpx.Client(transport=httpx.MockTransport(handler)))


def fixture(name):
    return json.loads((FIXTURES / name).read_text())


def test_parses_routes_with_monotonic_timeline():
    routes = client_returning((200, fixture("tomtom_route.json"))).routes(
        (40.0, -100.0), (40.1, -99.0), DEPART, gross_kg=30_000, alternatives=2
    )
    assert len(routes) == 2
    first = routes[0]
    assert first.length_m == 85_000
    assert first.duration_s == 3600
    assert first.points[0] == (40.0, -100.0)
    t = first.timeline
    assert (t.distances_m[-1], t.seconds[-1]) == (85_000, 3600)
    assert t.seconds_at(20_000) == 900
    assert all(a <= b for a, b in pairwise(t.seconds))
    assert first.roads == ("I-76", "US-34")


def test_sends_truck_parameters():
    seen = []
    client_returning((200, fixture("tomtom_route.json")), seen=seen).routes(
        (40.0, -100.0), (40.1, -99.0), DEPART, gross_kg=30_000, alternatives=2, via=[(40.5, -99.5)]
    )
    request = seen[0]
    params = request.url.params
    assert "40.0,-100.0:40.5,-99.5:40.1,-99.0" in request.url.path
    assert params["travelMode"] == "truck"
    assert params["vehicleCommercial"] == "true"
    assert params["vehicleWeight"] == "30000"
    assert params["maxAlternatives"] == "2"
    assert params["departAt"] == "2026-12-14T13:00:00Z"
    assert params["avoid"] == "borderCrossings"
    assert set(params.get_list("extendedRouteRepresentation")) == {"distance", "travelTime"}


def test_retries_without_alternatives_when_compute_time_runs_out():
    seen = []
    too_slow = {"detailedError": {"code": "COMPUTE_TIME_LIMIT_EXCEEDED", "message": "slow"}}
    routes = client_returning(
        (400, too_slow), (200, fixture("tomtom_route.json")), seen=seen
    ).routes((40.0, -100.0), (40.1, -99.0), DEPART, gross_kg=30_000, alternatives=2)
    assert len(routes) == 2
    assert [r.url.params["maxAlternatives"] for r in seen] == ["2", "0"]


def test_no_route_raises_provider_error():
    no_route = {"detailedError": {"code": "NO_ROUTE_FOUND", "message": "No route found."}}
    with pytest.raises(ProviderError) as error:
        client_returning((400, no_route)).routes(
            (40.0, -100.0), (21.3, -157.8), DEPART, gross_kg=30_000, alternatives=2
        )
    assert error.value.code == "NO_ROUTE_FOUND"


def test_search_returns_places():
    seen = []
    places = client_returning((200, fixture("tomtom_search.json")), seen=seen).search("denver")
    assert places == [
        Place("Denver, CO", 39.74, -104.99),
        Place("Denver International Airport, 8500 Peña Blvd, Denver, CO 80249", 39.85, -104.67),
    ]
    assert seen[0].url.params["countrySet"] == "US"
    assert seen[0].url.params["typeahead"] == "true"


def test_search_query_stays_one_path_segment():
    seen = []
    client_returning((200, {"results": []}), seen=seen).search("../../routing/x?key=y #1")
    assert seen[0].url.raw_path.startswith(
        b"/search/2/search/..%2F..%2Frouting%2Fx%3Fkey%3Dy%20%231.json"
    )
    assert seen[0].url.params["key"] == "test-key"


def test_routing_budget_is_enforced():
    limiter = CallLimiter(per_min=1, per_hour=10, per_day=10, clock=lambda: 0.0)
    client = client_returning((200, fixture("tomtom_route.json")))
    client._limiter = limiter
    client.routes((40.0, -100.0), (40.1, -99.0), DEPART, gross_kg=30_000, alternatives=2)
    with pytest.raises(ProviderError) as error:
        client.routes((40.0, -100.0), (40.2, -99.0), DEPART, gross_kg=30_000, alternatives=2)
    assert error.value.code == "ROUTING_BUSY"


def test_cached_routes_skip_the_budget():
    limiter = CallLimiter(per_min=1, per_hour=10, per_day=10, clock=lambda: 0.0)
    client = client_returning((200, fixture("tomtom_route.json")))
    client._limiter = limiter
    for _ in range(2):
        client.routes((40.0, -100.0), (40.1, -99.0), DEPART, gross_kg=30_000, alternatives=2)


def test_road_numbers_ignore_direction():
    instructions = [
        {"routeOffsetInMeters": 0, "roadNumbers": ["I-80 E"]},
        {"routeOffsetInMeters": 100, "roadNumbers": ["US-287 S"]},
        {"routeOffsetInMeters": 150, "roadNumbers": ["I-80 W"]},
    ]
    assert _main_roads(instructions, 400) == ("I-80", "US-287")
