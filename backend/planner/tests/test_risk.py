import math

import pytest
from hypothesis import given
from hypothesis import strategies as st

from planner.domain.risk import (
    Conditions,
    Level,
    classify,
    rain_level,
    risk_index,
    snow_level,
    wind_level,
)

L, M, H, S, NT = Level.LOW, Level.MODERATE, Level.HIGH, Level.SEVERE, Level.NO_TRAVEL


def calm(**overrides):
    values = {"wind_mph": 5.0, "gust_mph": None, "rain_in_hr": 0.0, "snow_in_hr": 0.0}
    values.update(overrides)
    return Conditions(**values)


@pytest.mark.parametrize(
    ("mph", "expected"),
    [(0, L), (24.99, L), (25, M), (34.99, M), (35, H), (44.99, H), (45, S), (54.99, S), (55, NT)],
)
def test_wind_bands(mph, expected):
    assert wind_level(mph) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [
        (0, L),
        (0.0999, L),
        (0.10, M),
        (0.2499, M),
        (0.25, H),
        (0.4999, H),
        (0.50, S),
        (1.00, S),
        (1.0001, NT),
    ],
)
def test_rain_bands(inches, expected):
    assert rain_level(inches) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [(0, L), (0.4999, L), (0.5, M), (0.9999, M), (1.0, H), (2.0, S), (3.0, S), (3.0001, NT)],
)
def test_snow_bands(inches, expected):
    assert snow_level(inches) == expected


@pytest.mark.parametrize(
    ("wind", "load", "expected"),
    [
        (45, 30_000, S),
        (45, 30_001, NT),
        (54.9, 30_001, NT),
        (35, 40_000, H),
        (35, 40_001, S),
        (44.9, 40_001, S),
        (34.9, 80_000, M),
        (55, 0, NT),
    ],
)
def test_load_rules(wind, load, expected):
    assert classify(calm(wind_mph=wind), load).level == expected


def test_factors_name_wind_and_load_when_load_escalates():
    assert classify(calm(wind_mph=47), 35_000).factors == ("wind", "load")


def test_factors_name_only_the_worst_factor():
    assert classify(calm(wind_mph=10, rain_in_hr=0.6), 20_000).factors == ("rain",)


def test_factors_list_every_factor_at_the_worst_level():
    rating = classify(calm(wind_mph=36, rain_in_hr=0.3), 10_000)
    assert rating.level == H
    assert rating.factors == ("wind", "rain")


winds = st.floats(min_value=0, max_value=120, allow_nan=False)
rains = st.floats(min_value=0, max_value=5, allow_nan=False)
snows = st.floats(min_value=0, max_value=8, allow_nan=False)
loads = st.floats(min_value=0, max_value=80_000, allow_nan=False)


@given(winds, rains, snows, loads)
def test_level_is_worst_component(wind, rain, snow, load):
    level = classify(calm(wind_mph=wind, rain_in_hr=rain, snow_in_hr=snow), load).level
    wind_only = classify(calm(wind_mph=wind), load).level
    assert level == max(wind_only, rain_level(rain), snow_level(snow))


@given(winds, rains, snows, loads, st.sampled_from(["wind", "rain", "snow", "load"]))
def test_more_of_anything_never_lowers_the_level(wind, rain, snow, load, which):
    before = classify(calm(wind_mph=wind, rain_in_hr=rain, snow_in_hr=snow), load).level
    bumped = {"wind": wind, "rain": rain, "snow": snow, "load": load}
    bumped[which] += 0.5 if which != "load" else 5_000
    after = classify(
        calm(wind_mph=bumped["wind"], rain_in_hr=bumped["rain"], snow_in_hr=bumped["snow"]),
        bumped["load"],
    ).level
    assert after >= before


@given(winds, rains, snows, loads)
def test_risk_index_floor_matches_level(wind, rain, snow, load):
    c = calm(wind_mph=wind, rain_in_hr=rain, snow_in_hr=snow)
    index = risk_index(c, load)
    assert 0 <= index < 5
    assert math.floor(index) == classify(c, load).level
