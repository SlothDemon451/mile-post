import json
from functools import cache

import httpx
from django.conf import settings
from django.http import StreamingHttpResponse
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from planner.providers.common import CallLimiter, ProviderError
from planner.providers.openmeteo import OpenMeteoClient, free_tier_limiter
from planner.providers.tomtom import TomTomClient
from planner.services.plan import run_plan
from planner.services.scenarios import SCENARIOS

from .serializers import PlanRequestSerializer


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


class PlanView(APIView):
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "plans"

    def post(self, request):
        serializer = PlanRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response({"errors": serializer.errors}, status=400)

        inp = serializer.plan_input()
        messages = run_plan(inp, get_tomtom(), get_weather(inp.mode == "replay"), timezone.now())
        response = StreamingHttpResponse(
            (json.dumps(m, separators=(",", ":")) + "\n" for m in messages),
            content_type="application/x-ndjson",
        )
        response["X-Accel-Buffering"] = "no"
        response["Cache-Control"] = "no-store"
        return response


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
            {"results": [{"label": p.label, "lat": p.lat, "lon": p.lon} for p in results]}
        )


@api_view(["GET"])
def scenarios(request):
    return Response(SCENARIOS)
