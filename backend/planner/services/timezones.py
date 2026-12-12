from datetime import UTC, datetime
from functools import cache
from zoneinfo import ZoneInfo

from timezonefinder import TimezoneFinder

from planner.domain.geometry import LatLon


@cache
def _finder() -> TimezoneFinder:
    return TimezoneFinder()


def tz_name(point: LatLon) -> str:
    lat, lon = point
    return _finder().timezone_at(lat=lat, lng=lon) or "UTC"


def resolve_departure(point: LatLon, local: datetime) -> datetime:
    """Local wall-clock time at `point` to UTC. Rejects times skipped or repeated by DST."""
    tz = ZoneInfo(tz_name(point))
    first, second = local.replace(tzinfo=tz, fold=0), local.replace(tzinfo=tz, fold=1)
    if first.utcoffset() != second.utcoffset():
        round_trip = first.astimezone(UTC).astimezone(tz).replace(tzinfo=None)
        raise ValueError("nonexistent" if round_trip != local else "ambiguous")
    return first.astimezone(UTC)
