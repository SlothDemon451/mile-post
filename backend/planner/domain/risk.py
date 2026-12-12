from bisect import bisect_right
from dataclasses import dataclass
from enum import IntEnum


class Level(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


@dataclass(frozen=True)
class Conditions:
    wind_mph: float
    gust_mph: float | None
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True)
class Rating:
    level: Level
    factors: tuple[str, ...]


# Values just below a band edge must stay in the lower band when mapped to a continuous index.
_MAX_FRACTION = 0.999999


@dataclass(frozen=True)
class Bands:
    starts: tuple[float, float, float]  # inclusive lower bounds of Moderate, High, Severe
    no_travel: float
    no_travel_inclusive: bool
    index_cap: float  # where the open-ended No Travel band tops out on the heatmap scale

    def level(self, value: float) -> Level:
        if value > self.no_travel or (self.no_travel_inclusive and value == self.no_travel):
            return Level.NO_TRAVEL
        return Level(bisect_right(self.starts, value))

    def fraction(self, value: float) -> float:
        """Position of value within its band, in [0, 1)."""
        edges = (0.0, *self.starts, self.no_travel, self.index_cap)
        k = self.level(value)
        low, high = edges[k], edges[k + 1]
        return min(max((value - low) / (high - low), 0.0), _MAX_FRACTION)

    def index(self, value: float) -> float:
        return self.level(value) + self.fraction(value)


WIND = Bands(starts=(25, 35, 45), no_travel=55, no_travel_inclusive=True, index_cap=75)
RAIN = Bands(starts=(0.10, 0.25, 0.50), no_travel=1.00, no_travel_inclusive=False, index_cap=2.0)
SNOW = Bands(starts=(0.5, 1.0, 2.0), no_travel=3.0, no_travel_inclusive=False, index_cap=5.0)

# Wind level -> (load above which it escalates, escalated level)
LOAD_ESCALATIONS = {
    Level.SEVERE: (30_000, Level.NO_TRAVEL),
    Level.HIGH: (40_000, Level.SEVERE),
}


def wind_level(mph: float) -> Level:
    return WIND.level(mph)


def rain_level(in_hr: float) -> Level:
    return RAIN.level(in_hr)


def snow_level(in_hr: float) -> Level:
    return SNOW.level(in_hr)


def _escalate(level: Level, load_lb: float) -> Level:
    rule = LOAD_ESCALATIONS.get(level)
    if rule and load_lb > rule[0]:
        return rule[1]
    return level


def classify(conditions: Conditions, load_lb: float) -> Rating:
    wind = wind_level(conditions.wind_mph)
    loaded_wind = _escalate(wind, load_lb)
    levels = {
        "wind": loaded_wind,
        "rain": rain_level(conditions.rain_in_hr),
        "snow": snow_level(conditions.snow_in_hr),
    }
    worst = max(levels.values())
    factors = tuple(name for name, level in levels.items() if level == worst)
    if loaded_wind > wind and "wind" in factors:
        factors += ("load",)
    return Rating(worst, factors)


def risk_index(conditions: Conditions, load_lb: float) -> float:
    """Continuous risk in [0, 5) whose floor is always the classified level."""
    wind = _escalate(wind_level(conditions.wind_mph), load_lb) + WIND.fraction(conditions.wind_mph)
    return max(wind, RAIN.index(conditions.rain_in_hr), SNOW.index(conditions.snow_in_hr))
