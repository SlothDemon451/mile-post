import os
from datetime import UTC, datetime
from pathlib import Path

from planner.api.streaming import ndjson_lines
from planner.providers.fakes import FakeTomTom, FakeWeather
from planner.providers.tomtom import Place
from planner.services.plan import PlanInput, run_plan

from .helpers import raw_route, straight

# Shared with the frontend, which parses it with its own schemas.
CONTRACT = Path(__file__).resolve().parents[3] / "contracts" / "sample-plan.ndjson"

ORIGIN = Place("Kearney, NE", 40.70, -99.08)
DESTINATION = Place("Lincoln, NE", 40.81, -96.70)


def weather(point, hour):
    _, lon = point
    if lon > -97.3:
        return (None, None, None, None)
    if lon > -98.3:
        return (38.0, 52.0, 0.3, 0.0)
    return (12.0, 18.0, 0.0, 0.6)


def sample_messages():
    direct = raw_route(straight((ORIGIN.lat, ORIGIN.lon), (DESTINATION.lat, DESTINATION.lon)))
    north = raw_route(
        straight((ORIGIN.lat, ORIGIN.lon), (41.05, -97.9), n=30)
        + straight((41.05, -97.9), (DESTINATION.lat, DESTINATION.lon), n=30)[1:],
        mph=60,
        roads=("US-30",),
    )
    inp = PlanInput(ORIGIN, DESTINATION, datetime(2026, 12, 14, 6), 42_000, 25, "live")
    tomtom = FakeTomTom(lambda via: [direct, north])
    return run_plan(inp, tomtom, FakeWeather(weather), datetime(2026, 12, 13, 12, tzinfo=UTC))


def test_sample_plan_matches_the_shared_contract():
    text = b"".join(ndjson_lines(sample_messages())).decode()
    if os.environ.get("UPDATE_CONTRACT"):
        CONTRACT.parent.mkdir(exist_ok=True)
        CONTRACT.write_text(text, encoding="utf-8", newline="\n")
    assert CONTRACT.read_text(encoding="utf-8") == text, (
        "The API output changed: rerun with UPDATE_CONTRACT=1 and run the frontend tests."
    )
