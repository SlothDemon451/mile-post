import time

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from planner.api import views
from planner.api.serializers import PlanRequestSerializer
from planner.api.streaming import ndjson_lines
from planner.services import scenarios
from planner.services.plan import run_plan

# The free weather tier limits calls per minute.
BUSY_WAIT_S = 61


class Command(BaseCommand):
    help = "Record each storm preset so replays are served without calling the weather service."

    def handle(self, *args, **options):
        scenarios.RECORDINGS.mkdir(parents=True, exist_ok=True)
        for scenario in scenarios.SCENARIOS:
            serializer = PlanRequestSerializer(data=scenario["request"])
            serializer.is_valid(raise_exception=True)
            messages = self._run(serializer.plan_input())
            path = scenarios.recording_path(scenario["id"])
            path.write_bytes(b"".join(ndjson_lines(messages)))
            self.stdout.write(f"Recorded {scenario['id']} ({path.stat().st_size // 1024} KB)")

    def _run(self, inp):
        while True:
            messages = list(
                run_plan(inp, views.get_tomtom(), views.get_weather(True), timezone.now())
            )
            error = next((m for m in messages if m["type"] == "error"), None)
            if error is None:
                return messages
            if error["code"] != "WEATHER_BUSY":
                raise CommandError(error["message"])
            self.stdout.write(f"Weather service busy, waiting {BUSY_WAIT_S} s")
            time.sleep(BUSY_WAIT_S)
