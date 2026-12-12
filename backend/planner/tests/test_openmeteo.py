import copy
import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from planner.providers import openmeteo
from planner.providers.common import CallLimiter, ProviderError
from planner.providers.openmeteo import OpenMeteoClient, WeatherBusy, free_tier_limiter

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "openmeteo_multi.json").read_text())
POINTS = [(41.80, -107.25), (39.75, -104.95)]
START = datetime(2026, 12, 13, 12, tzinfo=UTC)
END = datetime(2026, 12, 13, 16, tzinfo=UTC)


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def client(body=FIXTURE, status=200, limiter=None, seen=None, historical=False):
    def handler(request):
        if seen is not None:
            seen.append(request)
        return httpx.Response(status, json=body)

    http = httpx.Client(transport=httpx.MockTransport(handler))
    return OpenMeteoClient(http, limiter or free_tier_limiter(), historical=historical)


def test_parses_series_and_adds_showers_to_rain():
    series = client().fetch(POINTS, START, END)
    first = series[POINTS[0]]
    assert first.start == START
    assert first.wind_mph == (10.3, 14.4, 18.9, 20.0, 24.2)
    assert first.rain_in_hr == pytest.approx((0.0, 0.07, 0.25, 0.0, 0.0))
    assert first.snow_in_hr[3] == 0.4
    assert first.gust_mph[4] == 36.7


def test_keeps_missing_values_as_none():
    series = client().fetch(POINTS, START, END)
    assert series[POINTS[1]].wind_mph[3] is None


def test_sends_units_and_window():
    seen = []
    client(seen=seen).fetch(POINTS, START, END)
    form = dict(httpx.QueryParams(seen[0].content.decode()))
    assert seen[0].method == "POST"
    assert form["latitude"] == "41.8,39.75"
    assert form["wind_speed_unit"] == "mph"
    assert form["precipitation_unit"] == "inch"
    assert form["start_hour"] == "2026-12-13T12:00"
    assert form["end_hour"] == "2026-12-13T16:00"
    assert form["hourly"] == "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall"


def test_wrong_units_raise():
    body = copy.deepcopy(FIXTURE)
    body[0]["hourly_units"]["wind_speed_10m"] = "km/h"
    with pytest.raises(ProviderError):
        client(body).fetch(POINTS, START, END)


def test_cached_points_do_not_use_the_budget():
    clock = Clock()
    limiter = CallLimiter(per_min=2, per_hour=100, per_day=100, clock=clock)
    weather = client(limiter=limiter)
    weather.fetch(POINTS, START, END)
    weather.fetch(POINTS, START, END)
    assert limiter.reserve(1) is False


def test_busy_when_the_budget_is_spent():
    limiter = CallLimiter(per_min=1, per_hour=100, per_day=100, clock=Clock())
    with pytest.raises(WeatherBusy) as busy:
        client(limiter=limiter).fetch(POINTS, START, END)
    assert busy.value.retry_after == 60


def test_limiter_recovers_after_the_window():
    clock = Clock()
    limiter = CallLimiter(per_min=10, per_hour=15, per_day=100, clock=clock)
    assert limiter.reserve(10)
    assert not limiter.reserve(1)
    assert limiter.retry_after() == 60
    clock.now = 61
    assert limiter.reserve(5)
    assert not limiter.reserve(1)
    assert limiter.retry_after() == 3600 - 61


def test_server_error_raises_provider_error():
    with pytest.raises(ProviderError):
        client({"error": True, "reason": "down"}, status=503).fetch(POINTS, START, END)


def test_retry_after_waits_until_the_request_fits():
    clock = Clock()
    limiter = CallLimiter(per_min=100, per_hour=10, per_day=100, clock=clock)
    assert limiter.reserve(4)
    clock.now = 100
    assert limiter.reserve(4)
    assert not limiter.reserve(5)
    assert limiter.retry_after(5) == 3500
    assert limiter.retry_after(7) == 3600
    assert limiter.retry_after(2) == 1


def test_archived_weather_is_kept_longer_than_forecasts(monkeypatch):
    timeouts = []
    store = openmeteo.cache.set_many

    def spy(data, timeout):
        timeouts.append(timeout)
        store(data, timeout)

    monkeypatch.setattr(openmeteo.cache, "set_many", spy)
    client().fetch(POINTS, START, END)
    client(historical=True).fetch(POINTS, START, END)
    assert timeouts == [30 * 60, 7 * 24 * 3600]
