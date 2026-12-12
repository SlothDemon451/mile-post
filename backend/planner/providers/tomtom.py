import hashlib
import json
import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import quote

import httpx
from django.core.cache import cache

from planner.domain.geometry import LatLon
from planner.domain.timeline import Timeline

from .common import CallLimiter, ProviderError

BASE_URL = "https://api.tomtom.com"
ROUTE_CACHE_S = 30 * 60
# "I-80 E" and "I-80 W" are the same road.
DIRECTION = re.compile(r"\s+[NSEW]B?$")
SEARCH_CACHE_S = 24 * 60 * 60

# Typical 53 ft tractor-trailer.
TRUCK_PARAMS = {
    "travelMode": "truck",
    "vehicleCommercial": "true",
    "vehicleLength": "21.9",
    "vehicleWidth": "2.6",
    "vehicleHeight": "4.11",
    "vehicleNumberOfAxles": "5",
}


@dataclass(frozen=True)
class Place:
    label: str
    lat: float
    lon: float

    @property
    def point(self) -> LatLon:
        return (self.lat, self.lon)


@dataclass(frozen=True)
class RawRoute:
    points: tuple[LatLon, ...]
    length_m: float
    duration_s: float
    timeline: Timeline
    roads: tuple[str, ...] = ()


class TomTomClient:
    def __init__(
        self, api_key: str, http: httpx.Client | None = None, limiter: CallLimiter | None = None
    ):
        self._key = api_key
        self._http = http or httpx.Client(timeout=20)
        # Keeps routing inside the free tier's ~2,500 requests a day.
        self._limiter = limiter or CallLimiter(per_min=60, per_hour=400, per_day=2000)

    def routes(
        self,
        origin: LatLon,
        destination: LatLon,
        depart_at: datetime,
        gross_kg: float,
        alternatives: int,
        via: Sequence[LatLon] = (),
    ) -> list[RawRoute]:
        try:
            return self._routes(origin, destination, depart_at, gross_kg, alternatives, via)
        except ProviderError as error:
            if error.code == "COMPUTE_TIME_LIMIT_EXCEEDED" and alternatives > 0:
                return self._routes(origin, destination, depart_at, gross_kg, 0, via)
            raise

    def _routes(self, origin, destination, depart_at, gross_kg, alternatives, via):
        path = ":".join(f"{lat},{lon}" for lat, lon in (origin, *via, destination))
        params = [
            *TRUCK_PARAMS.items(),
            ("vehicleWeight", str(round(gross_kg))),
            ("departAt", depart_at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")),
            ("maxAlternatives", str(alternatives)),
            ("avoid", "borderCrossings"),
            ("routeRepresentation", "polyline"),
            ("computeTravelTimeFor", "all"),
            ("extendedRouteRepresentation", "distance"),
            ("extendedRouteRepresentation", "travelTime"),
            ("instructionsType", "coded"),
        ]
        data = self._get(
            f"/routing/1/calculateRoute/{path}/json", params, ROUTE_CACHE_S, self._limiter
        )
        routes = data.get("routes") or []
        if not routes:
            raise ProviderError("NO_ROUTE_FOUND", "No truck route was found between those places.")
        return [_parse_route(route) for route in routes]

    def search(self, query: str) -> list[Place]:
        params = [("typeahead", "true"), ("countrySet", "US"), ("limit", "6")]
        path = f"/search/2/search/{quote(query, safe='')}.json"
        data = self._get(path, params, SEARCH_CACHE_S)
        return [_parse_place(result) for result in data.get("results", [])]

    def _get(
        self,
        path: str,
        params: list[tuple[str, str]],
        ttl: int,
        limiter: CallLimiter | None = None,
    ) -> dict:
        if not self._key:
            raise ProviderError("NOT_CONFIGURED", "Routing is not configured on the server.")
        cache_key = "tomtom:" + hashlib.sha256(json.dumps([path, params]).encode()).hexdigest()
        if (cached := cache.get(cache_key)) is not None:
            return cached
        if limiter and not limiter.reserve(1):
            raise ProviderError("ROUTING_BUSY", "Routing is busy right now. Try again shortly.")

        try:
            response = self._http.get(BASE_URL + path, params=[*params, ("key", self._key)])
        except httpx.HTTPError as error:
            raise ProviderError(
                "UNAVAILABLE", "The routing service could not be reached."
            ) from error

        data = response.json() if response.content else {}
        if response.status_code != 200:
            detail = data.get("detailedError") or data.get("error") or {}
            raise ProviderError(
                detail.get("code", f"HTTP_{response.status_code}"),
                detail.get("message", "The routing service returned an error."),
            )
        cache.set(cache_key, data, ttl)
        return data


def _parse_route(route: dict) -> RawRoute:
    summary = route["summary"]
    length = float(summary["lengthInMeters"])
    duration = float(summary["travelTimeInSeconds"])
    points = tuple((p["latitude"], p["longitude"]) for leg in route["legs"] for p in leg["points"])
    marks = [
        (m["distanceInMeters"], m["travelTimeInSeconds"])
        for m in route.get("progress") or []
        if "distanceInMeters" in m and "travelTimeInSeconds" in m
    ]
    instructions = (route.get("guidance") or {}).get("instructions", [])
    marks += [
        (i["routeOffsetInMeters"], i["travelTimeInSeconds"])
        for i in instructions
        if "routeOffsetInMeters" in i and "travelTimeInSeconds" in i
    ]
    return RawRoute(
        points,
        length,
        duration,
        Timeline.from_marks(marks, length, duration),
        _main_roads(instructions, length),
    )


def _main_roads(instructions: list[dict], length_m: float, count: int = 2) -> tuple[str, ...]:
    """Road numbers covering the most distance, credited from each instruction to the next."""
    metres: dict[str, float] = {}
    offsets = [i.get("routeOffsetInMeters", 0) for i in instructions] + [length_m]
    for instruction, start, end in zip(instructions, offsets, offsets[1:], strict=False):
        if numbers := instruction.get("roadNumbers"):
            road = DIRECTION.sub("", numbers[0])
            metres[road] = metres.get(road, 0) + end - start
    return tuple(sorted(metres, key=metres.get, reverse=True)[:count])


def _parse_place(result: dict) -> Place:
    address = result.get("address", {}).get("freeformAddress", "")
    name = result.get("poi", {}).get("name")
    label = f"{name}, {address}" if name else address
    position = result["position"]
    return Place(label, position["lat"], position["lon"])
