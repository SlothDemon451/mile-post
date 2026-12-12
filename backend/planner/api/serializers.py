from datetime import datetime, timedelta

from django.utils import timezone
from rest_framework import serializers

from planner.domain.geometry import MILE_M, haversine_m
from planner.providers.tomtom import Place
from planner.services.plan import PlanInput
from planner.services.timezones import resolve_departure, tz_name

# Generous box around the 50 states.
US_LAT = (18.0, 72.0)
US_LON = (-180.0, -65.0)
MIN_TRIP_MI = 5
MAX_DAYS_AHEAD = 7
REPLAY_EARLIEST = datetime(2022, 1, 1)
REPLAY_MIN_AGE = timedelta(days=3)


class PlaceSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)
    label = serializers.CharField(max_length=200)


class PlanRequestSerializer(serializers.Serializer):
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure_local = serializers.CharField(max_length=32)
    load_lb = serializers.IntegerField(min_value=1, max_value=80_000)
    spacing_mi = serializers.ChoiceField(choices=[10, 25, 50])
    mode = serializers.ChoiceField(choices=["live", "replay"], default="live")

    def validate_origin(self, value: dict) -> dict:
        return _in_us(value)

    def validate_destination(self, value: dict) -> dict:
        return _in_us(value)

    def validate_departure_local(self, value: str) -> datetime:
        try:
            parsed = datetime.fromisoformat(value)
        except ValueError:
            raise serializers.ValidationError("Use the format YYYY-MM-DDTHH:MM.") from None
        if parsed.tzinfo is not None:
            raise serializers.ValidationError("Give the local time without a UTC offset.")
        return parsed.replace(second=0, microsecond=0)

    def validate(self, attrs):
        origin, destination = Place(**attrs["origin"]), Place(**attrs["destination"])
        if haversine_m(origin.point, destination.point) < MIN_TRIP_MI * MILE_M:
            raise serializers.ValidationError(
                {
                    "destination": [
                        f"Origin and destination must be at least {MIN_TRIP_MI} miles apart."
                    ]
                }
            )

        local = attrs["departure_local"]
        try:
            departure = resolve_departure(origin.point, local)
        except ValueError as error:
            raise serializers.ValidationError(
                {"departure_local": [_dst_message(local, tz_name(origin.point), str(error))]}
            ) from None

        if problem := _timing_problem(attrs["mode"], departure, timezone.now()):
            raise serializers.ValidationError({"departure_local": [problem]})

        attrs["origin"], attrs["destination"] = origin, destination
        return attrs

    def plan_input(self) -> PlanInput:
        return PlanInput(**self.validated_data)


def _in_us(place: dict) -> dict:
    if not (US_LAT[0] <= place["lat"] <= US_LAT[1] and US_LON[0] <= place["lon"] <= US_LON[1]):
        raise serializers.ValidationError("Only US locations are supported.")
    return place


def _timing_problem(mode: str, departure: datetime, now: datetime) -> str | None:
    if mode == "live":
        if departure < now - timedelta(hours=1):
            return "Departure can't be in the past."
        if departure > now + timedelta(days=MAX_DAYS_AHEAD):
            return f"Departure can be at most {MAX_DAYS_AHEAD} days ahead."
        return None
    if departure.replace(tzinfo=None) < REPLAY_EARLIEST:
        return "Archived weather starts in 2022."
    if departure > now - REPLAY_MIN_AGE:
        return "Replays need a departure at least 3 days in the past."
    return None


def _dst_message(local: datetime, tz: str, problem: str) -> str:
    clock = f"{(local.hour - 1) % 12 + 1}:{local.minute:02d} {'AM' if local.hour < 12 else 'PM'}"
    day = f"{local:%b} {local.day}"
    if problem == "nonexistent":
        return f"{clock} doesn't exist on {day} in {tz} because clocks spring forward."
    return (
        f"{clock} happens twice on {day} in {tz} because clocks fall back."
        " Pick a time outside that hour."
    )
