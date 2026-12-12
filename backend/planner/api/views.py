from functools import cache

import httpx
from django.conf import settings
from django.http import Http404
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from planner.providers.common import CallLimiter, ProviderError
from planner.providers.openmeteo import OpenMeteoClient, free_tier_limiter
from planner.providers.tomtom import TomTomClient
from planner.services import scenarios
from planner.services.plan import run_plan
from planner.services.timezones import tz_name

from .serializers import PlanRequestSerializer
from .streaming import ndjson_response


@cache
def get_tomtom() -> TomTomClient:
    return TomTomClient(settings.TOMTOM_API_KEY)


@cache
def _limiter() -> CallLimiter:
    return free_tier_limiter()


@cache
def get_weather(historical: bool) -> OpenMeteoClient:
    return OpenMeteoClient(httpx.Client(timeout=15), _limiter(), historical=historical)


@api_view(["GET"])
def health(request):
    return Response({"status": "ok"})


def _plan(inp):
    return run_plan(inp, get_tomtom(), get_weather(inp.mode == "replay"), timezone.now())


class PlanView(APIView):
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "plans"

    def post(self, request):
        serializer = PlanRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response({"errors": serializer.errors}, status=400)

        return ndjson_response(request, _plan(serializer.plan_input()))


class PlacesView(APIView):
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "places"

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        if not 3 <= len(query) <= 100:
            return Response({"errors": {"q": ["Type at least 3 characters."]}}, status=400)
        try:
            results = get_tomtom().search(query)
        except ProviderError as error:
            return Response({"error": error.message}, status=502)
        return Response(
            {
                "results": [
                    {"label": p.label, "lat": p.lat, "lon": p.lon, "tz": tz_name(p.point)}
                    for p in results
                ]
            }
        )


@api_view(["GET"])
def scenario_list(request):
    return Response(scenarios.SCENARIOS)


class ScenarioPlanView(APIView):
    """Serves the recorded plan for a storm preset, or plans it live if there is no recording."""

    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "replays"

    def get(self, request, scenario_id):
        scenario = scenarios.by_id(scenario_id)
        if scenario is None:
            raise Http404
        recording = scenarios.recorded_messages(scenario_id)
        if recording is not None:
            return ndjson_response(request, recording)
        serializer = PlanRequestSerializer(data=scenario["request"])
        serializer.is_valid(raise_exception=True)
        return ndjson_response(request, _plan(serializer.plan_input()))
