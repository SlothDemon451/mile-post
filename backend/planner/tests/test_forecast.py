from datetime import UTC, datetime, timedelta

from planner.domain.forecast import HourlySeries, conditions_at
from planner.domain.risk import Level, rain_level, wind_level

START = datetime(2026, 12, 14, 12, tzinfo=UTC)


def series(**overrides):
    values = {
        "start": START,
        "wind_mph": (10.0, 20.0, 30.0, 40.0, 50.0, 60.0),
        "gust_mph": (15.0, 25.0, 35.0, 45.0, 55.0, 65.0),
        "rain_in_hr": (0.0, 0.01, 0.02, 0.03, 0.04, 0.05),
        "snow_in_hr": (0.0, 0.1, 0.2, 0.3, 0.4, 0.5),
    }
    values.update(overrides)
    return HourlySeries(**values)


def at(hours: float) -> datetime:
    return START + timedelta(hours=hours)


def test_wind_is_interpolated_between_hours():
    assert conditions_at(series(), at(1.5)).wind_mph == 25.0


def test_wind_on_the_hour_is_exact():
    assert conditions_at(series(), at(2)).wind_mph == 30.0


def test_precipitation_uses_the_hour_being_driven_through():
    c = conditions_at(series(), at(2 + 20 / 60))
    assert c.rain_in_hr == 0.03
    assert c.snow_in_hr == 0.3
    assert c.gust_mph == 45.0


def test_eta_on_the_hour_reads_the_following_bucket():
    assert conditions_at(series(), at(2)).rain_in_hr == 0.03


def test_eta_at_or_past_the_last_hour_is_unknown():
    assert conditions_at(series(), at(5)) is None
    assert conditions_at(series(), at(9)) is None


def test_eta_before_the_series_is_unknown():
    assert conditions_at(series(), at(-0.5)) is None


def test_missing_required_value_is_unknown():
    rain = (0.0, 0.01, 0.02, None, 0.04, 0.05)
    assert conditions_at(series(rain_in_hr=rain), at(2.5)) is None


def test_missing_wind_on_either_side_is_unknown():
    wind = (10.0, 20.0, None, 40.0, 50.0, 60.0)
    assert conditions_at(series(wind_mph=wind), at(1.5)) is None


def test_missing_gust_is_allowed():
    gust = (None,) * 6
    c = conditions_at(series(gust_mph=gust), at(1.5))
    assert c is not None
    assert c.gust_mph is None


def test_values_are_rated_at_forecast_precision():
    rain_plus_showers = 0.01 + 0.09
    c = conditions_at(
        series(wind_mph=(34.0, 35.0, 0, 0, 0, 0), rain_in_hr=(0, rain_plus_showers, 0, 0, 0, 0)),
        at(0.96),
    )
    assert (c.wind_mph, c.rain_in_hr) == (35.0, 0.1)
    assert wind_level(c.wind_mph) == Level.HIGH
    assert rain_level(c.rain_in_hr) == Level.MODERATE
