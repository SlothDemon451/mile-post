"""Past storms that can be replayed with the archived forecast from the day."""

import json
from pathlib import Path

from .timezones import tz_name

# Written by `manage.py record_scenarios`.
RECORDINGS = Path(__file__).resolve().parents[1] / "recordings"


def _place(label: str, lat: float, lon: float) -> dict:
    return {"label": label, "lat": lat, "lon": lon, "tz": tz_name((lat, lon))}


def _scenario(
    id: str,
    title: str,
    summary: str,
    origin: dict,
    destination: dict,
    departure_local: str,
    load_lb: int,
    spacing_mi: int,
) -> dict:
    return {
        "id": id,
        "title": title,
        "summary": summary,
        "request": {
            "origin": origin,
            "destination": destination,
            "departure_local": departure_local,
            "load_lb": load_lb,
            "spacing_mi": spacing_mi,
            "mode": "replay",
        },
    }


SCENARIOS = (
    _scenario(
        "wyoming-wind",
        "Wyoming wind on I-80",
        "Salt Lake City to Denver on May 6, 2024, with 48 mph winds and gusts over 70 mph on I-80.",
        _place("Salt Lake City, UT", 40.7608, -111.8910),
        _place("Denver, CO", 39.7392, -104.9903),
        "2024-05-06T08:00",
        38_000,
        25,
    ),
    _scenario(
        "lake-effect-snow",
        "Lake-effect snow near Buffalo",
        "Erie to Rochester on Nov 18, 2022, with over an inch of snow an hour forecast on I-90.",
        _place("Erie, PA", 42.1292, -80.0851),
        _place("Rochester, NY", 43.1566, -77.6088),
        "2022-11-18T07:00",
        30_000,
        10,
    ),
    _scenario(
        "hurricane-milton",
        "Hurricane Milton",
        "Tampa to Jacksonville on Oct 9, 2024, hours before Milton made landfall.",
        _place("Tampa, FL", 27.9506, -82.4572),
        _place("Jacksonville, FL", 30.3322, -81.6557),
        "2024-10-09T17:00",
        25_000,
        10,
    ),
)


def by_id(scenario_id: str) -> dict | None:
    return next((s for s in SCENARIOS if s["id"] == scenario_id), None)


def recording_path(scenario_id: str) -> Path:
    return RECORDINGS / f"{scenario_id}.ndjson"


def recorded_messages(scenario_id: str) -> list[dict] | None:
    path = recording_path(scenario_id)
    if not path.exists():
        return None
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
