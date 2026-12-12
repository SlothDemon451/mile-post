import threading
import time
from collections import deque
from collections.abc import Callable, Sequence
from datetime import UTC, datetime

import httpx
from django.core.cache import cache

from planner.domain.forecast import HourlySeries
from planner.domain.geometry import LatLon

from .tomtom import ProviderError

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
HISTORICAL_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"
HOURLY = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall")
EXPECTED_UNITS = {
    "wind_speed_10m": "mp/h",
    "wind_gusts_10m": "mp/h",
    "rain": "inch",
    "showers": "inch",
    "snowfall": "inch",
}
BATCH = 1000
CACHE_S = 30 * 60
HOUR_FMT = "%Y-%m-%dT%H:%M"


class WeatherBusy(Exception):
    def __init__(self, retry_after: int):
        super().__init__(f"Weather service busy, retry in {retry_after}s")
        self.retry_after = retry_after


class CallLimiter:
    """Sliding-window budget kept about 10% under Open-Meteo's free limits."""

    def __init__(
        self,
        per_min: int = 540,
        per_hour: int = 4500,
        per_day: int = 9000,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._windows = ((60, per_min), (3600, per_hour), (86400, per_day))
        self._clock = clock
        self._calls: deque[tuple[float, int]] = deque()
        self._lock = threading.Lock()

    def reserve(self, n: int) -> bool:
        with self._lock:
            now = self._clock()
            self._expire(now)
            if any(self._used(now, span) + n > limit for span, limit in self._windows):
                return False
            self._calls.append((now, n))
            return True

    def retry_after(self, n: int = 1) -> int:
        """Seconds until a reservation of `n` calls would fit."""
        with self._lock:
            now = self._clock()
            self._expire(now)
            wait = 0.0
            for span, limit in self._windows:
                excess = self._used(now, span) + n - limit
                for t, count in self._calls:
                    if excess <= 0:
                        break
                    if now - t < span:
                        excess -= count
                        wait = max(wait, span - (now - t))
                if excess > 0:
                    wait = max(wait, span)
            return max(1, round(wait))

    def _used(self, now: float, span: int) -> int:
        return sum(n for t, n in self._calls if now - t < span)

    def _expire(self, now: float) -> None:
        while self._calls and now - self._calls[0][0] >= self._windows[-1][0]:
            self._calls.popleft()


class OpenMeteoClient:
    def __init__(self, http: httpx.Client, limiter: CallLimiter, historical: bool = False):
        self._http = http
        self._limiter = limiter
        self._url = HISTORICAL_URL if historical else FORECAST_URL
        self._historical = historical

    def fetch(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> dict[LatLon, HourlySeries]:
        start, end = start.astimezone(UTC), end.astimezone(UTC)
        window = f"{start:{HOUR_FMT}}/{end:{HOUR_FMT}}"
        keys = {p: f"om:{int(self._historical)}:{window}:{p[0]:.2f},{p[1]:.2f}" for p in points}
        found = cache.get_many(list(keys.values()))
        result = {p: found[k] for p, k in keys.items() if k in found}
        missing = list(dict.fromkeys(p for p in points if p not in result))

        if missing and not self._limiter.reserve(len(missing)):
            raise WeatherBusy(self._limiter.retry_after(len(missing)))

        for i in range(0, len(missing), BATCH):
            batch = missing[i : i + BATCH]
            fetched = self._request(batch, start, end)
            cache.set_many({keys[p]: s for p, s in fetched.items()}, CACHE_S)
            result.update(fetched)
        return result

    def _request(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> dict[LatLon, HourlySeries]:
        form = {
            "latitude": ",".join(f"{lat:g}" for lat, _ in points),
            "longitude": ",".join(f"{lon:g}" for _, lon in points),
            "hourly": ",".join(HOURLY),
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timezone": "GMT",
            "start_hour": start.strftime(HOUR_FMT),
            "end_hour": end.strftime(HOUR_FMT),
        }
        response = None
        for _ in range(2):
            try:
                response = self._http.post(self._url, data=form, timeout=30)
            except httpx.HTTPError:
                continue
            if response.status_code != 429 and response.status_code < 500:
                break
        if response is None or response.status_code != 200:
            raise ProviderError("WEATHER_UNAVAILABLE", "The weather service is unavailable.")

        body = response.json()
        locations = body if isinstance(body, list) else [body]
        if len(locations) != len(points):
            raise ProviderError("WEATHER_BAD_RESPONSE", "Unexpected weather response.")
        return {p: _parse(loc, start) for p, loc in zip(points, locations, strict=True)}


def _parse(location: dict, start: datetime) -> HourlySeries:
    units = location.get("hourly_units", {})
    if any(units.get(name) != unit for name, unit in EXPECTED_UNITS.items()):
        raise ProviderError("WEATHER_BAD_UNITS", "Unexpected weather units.")

    hourly = location["hourly"]
    if hourly["time"][0] != start.strftime(HOUR_FMT):
        raise ProviderError("WEATHER_BAD_RESPONSE", "Unexpected weather time window.")

    rain = tuple(
        None if r is None or s is None else r + s
        for r, s in zip(hourly["rain"], hourly["showers"], strict=True)
    )
    return HourlySeries(
        start=start,
        wind_mph=tuple(hourly["wind_speed_10m"]),
        gust_mph=tuple(hourly["wind_gusts_10m"]),
        rain_in_hr=rain,
        snow_in_hr=tuple(hourly["snowfall"]),
    )
