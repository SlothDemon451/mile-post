import math
from dataclasses import dataclass
from datetime import datetime

from .risk import Conditions

HOUR_S = 3600


@dataclass(frozen=True)
class HourlySeries:
    """Hourly forecast for one point. Index 0 is `start`, an on-the-hour UTC time.

    Wind is an instantaneous value at each timestamp. Rain (incl. showers), snow and
    gusts are totals or maxima over the hour that ends at each timestamp.
    """

    start: datetime
    wind_mph: tuple[float | None, ...]
    gust_mph: tuple[float | None, ...]
    rain_in_hr: tuple[float | None, ...]
    snow_in_hr: tuple[float | None, ...]


def conditions_at(series: HourlySeries, eta: datetime) -> Conditions | None:
    hours = (eta - series.start).total_seconds() / HOUR_S
    if hours < 0:
        return None
    hour = math.floor(hours)
    bucket = hour + 1  # the hour the truck is driving through ends at the next timestamp
    if bucket >= len(series.wind_mph):
        return None

    wind_before, wind_after = series.wind_mph[hour], series.wind_mph[bucket]
    rain, snow = series.rain_in_hr[bucket], series.snow_in_hr[bucket]
    if None in (wind_before, wind_after, rain, snow):
        return None

    fraction = hours - hour
    wind = wind_before + (wind_after - wind_before) * fraction
    gust = series.gust_mph[bucket]
    # Rated at the forecast's own precision, which is also what the client shows.
    return Conditions(
        wind_mph=round(wind, 1),
        gust_mph=None if gust is None else round(gust, 1),
        rain_in_hr=round(rain, 3),
        snow_in_hr=round(snow, 3),
    )
