from collections.abc import Callable, Sequence
from datetime import datetime

from planner.domain.forecast import HourlySeries
from planner.domain.geometry import LatLon

from .tomtom import Place, RawRoute


class FakeTomTom:
    """Returns routes from `handler(via)`; records the via points of every call."""

    def __init__(self, handler: Callable[[tuple[LatLon, ...]], list[RawRoute]], places=()):
        self.handler = handler
        self.places = list(places)
        self.calls: list[tuple[LatLon, ...]] = []

    def routes(self, origin, destination, depart_at, gross_kg, alternatives, via=()):
        self.calls.append(tuple(via))
        return self.handler(tuple(via))

    def search(self, query: str) -> list[Place]:
        return [p for p in self.places if query.lower() in p.label.lower()]


class FakeWeather:
    """Builds hourly series from `fn(point, hour_index) -> (wind, gust, rain, snow)`."""

    def __init__(self, fn: Callable[[LatLon, int], tuple], error: Exception | None = None):
        self.fn = fn
        self.error = error
        self.requested: list[LatLon] = []

    def fetch(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> dict[LatLon, HourlySeries]:
        if self.error:
            raise self.error
        self.requested.extend(points)
        hours = int((end - start).total_seconds() // 3600) + 1
        series = {}
        for point in points:
            values = [self.fn(point, h) for h in range(hours)]
            series[point] = HourlySeries(
                start=start,
                wind_mph=tuple(v[0] for v in values),
                gust_mph=tuple(v[1] for v in values),
                rain_in_hr=tuple(v[2] for v in values),
                snow_in_hr=tuple(v[3] for v in values),
            )
        return series
