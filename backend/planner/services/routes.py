from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from planner.domain.geometry import LatLon, haversine_m, offset_point, overlap_fraction
from planner.providers.common import ProviderError
from planner.providers.tomtom import RawRoute

WANTED = 3
DETOUR_FRACTIONS = (0.3, 0.5, 0.7)
DETOUR_OFFSET_SHARE = 0.12
MIN_DETOUR_OFFSET_M = 8_000
MAX_SLOWDOWN = 1.5
MAX_OVERLAP = 0.8


def find_routes(
    client, origin: LatLon, destination: LatLon, depart_at: datetime, gross_kg: float
) -> tuple[list[RawRoute], list[str]]:
    routes = client.routes(origin, destination, depart_at, gross_kg, alternatives=WANTED - 1)
    accepted = routes[:WANTED]

    if len(accepted) < WANTED:
        fastest = min(r.duration_s for r in accepted)
        for candidate in sorted(
            _detours(client, origin, destination, depart_at, gross_kg), key=lambda r: r.duration_s
        ):
            if len(accepted) == WANTED:
                break
            if candidate.duration_s <= MAX_SLOWDOWN * fastest and all(
                overlap_fraction(candidate.points, r.points) < MAX_OVERLAP for r in accepted
            ):
                accepted.append(candidate)

    accepted.sort(key=lambda r: r.duration_s)
    notices = []
    if len(accepted) < WANTED:
        noun = "route" if len(accepted) == 1 else "routes"
        notices.append(f"Only {len(accepted)} distinct truck {noun} found for this trip.")
    return accepted, notices


def _detours(client, origin, destination, depart_at, gross_kg) -> list[RawRoute]:
    offset = max(DETOUR_OFFSET_SHARE * haversine_m(origin, destination), MIN_DETOUR_OFFSET_M)
    vias = [
        offset_point(origin, destination, fraction, offset, side)
        for fraction in DETOUR_FRACTIONS
        for side in (1, -1)
    ]

    def route_via(via: LatLon) -> list[RawRoute]:
        try:
            return client.routes(origin, destination, depart_at, gross_kg, 0, via=[via])
        except ProviderError:
            return []

    with ThreadPoolExecutor(max_workers=len(vias)) as pool:
        return [route for routes in pool.map(route_via, vias) for route in routes]
