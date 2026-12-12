import json
import zlib
from datetime import timedelta

import pytest
from django.utils import timezone

from planner.api import views
from planner.api.serializers import PlanRequestSerializer
from planner.providers.fakes import FakeTomTom, FakeWeather
from planner.services import scenarios

from .helpers import CHICAGO, DENVER, calm, raw_route, straight


@pytest.fixture
def fakes(monkeypatch):
    route = raw_route(straight((DENVER.lat, DENVER.lon), (CHICAGO.lat, CHICAGO.lon)))
    tomtom = FakeTomTom(lambda via: [route], places=[DENVER, CHICAGO])
    monkeypatch.setattr(views, "get_tomtom", lambda: tomtom)
    monkeypatch.setattr(views, "get_weather", lambda historical: FakeWeather(calm))
    return tomtom


def body(**overrides):
    departure = (timezone.now() + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
    data = {
        "origin": {"lat": DENVER.lat, "lon": DENVER.lon, "label": DENVER.label},
        "destination": {"lat": CHICAGO.lat, "lon": CHICAGO.lon, "label": CHICAGO.label},
        "departure_local": departure,
        "load_lb": 32_000,
        "spacing_mi": 25,
    }
    return data | overrides


def post(client, data):
    return client.post("/api/plans", json.dumps(data), content_type="application/json")


def test_plan_streams_ndjson(client, fakes):
    response = post(client, body())
    assert response.status_code == 200
    assert response["Content-Type"] == "application/x-ndjson"
    assert response["X-Accel-Buffering"] == "no"
    lines = b"".join(response.streaming_content).decode().strip().split("\n")
    assert [json.loads(line)["type"] for line in lines] == [
        "routes",
        "assessment",
        "heatmap",
        "done",
    ]


def test_each_message_is_sent_as_soon_as_it_is_ready(client, fakes, monkeypatch):
    weather = FakeWeather(calm)
    monkeypatch.setattr(views, "get_weather", lambda historical: weather)
    response = client.post(
        "/api/plans",
        json.dumps(body()),
        content_type="application/json",
        HTTP_ACCEPT_ENCODING="gzip",
    )
    assert response["Content-Encoding"] == "gzip"
    inflate = zlib.decompressobj(wbits=31)
    received = b""
    for chunk in response.streaming_content:
        received += inflate.decompress(chunk)
        if b"\n" in received:
            break
    assert json.loads(received.split(b"\n")[0])["type"] == "routes"
    assert weather.requested == []


@pytest.mark.parametrize(
    ("overrides", "field", "message"),
    [
        ({"load_lb": 0}, "load_lb", "Ensure this value is greater than or equal to 1."),
        ({"load_lb": 80_001}, "load_lb", "Ensure this value is less than or equal to 80000."),
        ({"spacing_mi": 15}, "spacing_mi", '"15" is not a valid choice.'),
        ({"departure_local": "2027-03-14T02:30"}, "departure_local", None),
        (
            {"departure_local": "2020-01-01T08:00"},
            "departure_local",
            "Departure can't be in the past.",
        ),
        ({"departure_local": "tomorrow"}, "departure_local", None),
    ],
)
def test_validation_errors(client, fakes, overrides, field, message):
    response = post(client, body(**overrides))
    assert response.status_code == 400
    errors = response.json()["errors"]
    assert field in errors
    if message:
        assert errors[field] == [message]


def test_dst_gap_message(client, fakes):
    errors = post(client, body(departure_local="2027-03-14T02:30")).json()["errors"]
    assert errors["departure_local"] == [
        "2:30 AM doesn't exist on Mar 14 in America/Denver because clocks spring forward."
    ]


def test_same_place_is_rejected(client, fakes):
    same = {"lat": DENVER.lat, "lon": DENVER.lon + 0.01, "label": "Denver"}
    errors = post(client, body(destination=same)).json()["errors"]
    assert errors["destination"] == ["Origin and destination must be at least 5 miles apart."]


def test_outside_us_is_rejected(client, fakes):
    paris = {"lat": 48.85, "lon": 2.35, "label": "Paris"}
    errors = post(client, body(destination=paris)).json()["errors"]
    assert errors["destination"] == ["Only US locations are supported."]


def test_too_far_ahead(client, fakes):
    later = (timezone.now() + timedelta(days=9)).strftime("%Y-%m-%dT%H:%M")
    errors = post(client, body(departure_local=later)).json()["errors"]
    assert errors["departure_local"] == ["Departure can be at most 7 days ahead."]


def test_places(client, fakes):
    response = client.get("/api/places", {"q": "denv"})
    assert response.status_code == 200
    assert response.json() == {
        "results": [{"label": "Denver, CO", "lat": 39.74, "lon": -104.99, "tz": "America/Denver"}]
    }


def test_places_needs_three_characters(client, fakes):
    assert client.get("/api/places", {"q": "de"}).status_code == 400


def test_scenarios_are_valid_replay_requests(client):
    response = client.get("/api/scenarios")
    assert response.status_code == 200
    scenarios = response.json()
    assert [s["id"] for s in scenarios] == ["wyoming-wind", "lake-effect-snow", "hurricane-milton"]
    for scenario in scenarios:
        assert scenario["title"] and scenario["summary"]
        assert scenario["request"]["origin"]["tz"].startswith("America/")
        serializer = PlanRequestSerializer(data=scenario["request"])
        assert serializer.is_valid(), serializer.errors
        assert serializer.plan_input().mode == "replay"


def test_recorded_scenario_is_served_without_api_calls(client, fakes, tmp_path, monkeypatch):
    monkeypatch.setattr(scenarios, "RECORDINGS", tmp_path)
    (tmp_path / "wyoming-wind.ndjson").write_bytes(b'{"type":"done"}\n')
    response = client.get("/api/scenarios/wyoming-wind/plan")
    assert response.status_code == 200
    assert response["Content-Type"] == "application/x-ndjson"
    assert b"".join(response.streaming_content) == b'{"type":"done"}\n'
    assert fakes.calls == []


def test_scenario_without_a_recording_is_planned_live(client, fakes, tmp_path, monkeypatch):
    monkeypatch.setattr(scenarios, "RECORDINGS", tmp_path)
    response = client.get("/api/scenarios/hurricane-milton/plan")
    lines = b"".join(response.streaming_content).decode().strip().split("\n")
    assert json.loads(lines[0])["mode"] == "replay"
    assert json.loads(lines[-1])["type"] == "done"


def test_unknown_scenario(client):
    assert client.get("/api/scenarios/nowhere/plan").status_code == 404
