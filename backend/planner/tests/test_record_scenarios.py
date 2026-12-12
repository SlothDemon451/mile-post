import json

from django.core.management import call_command

from planner.api import views
from planner.providers.fakes import FakeTomTom, FakeWeather
from planner.providers.openmeteo import WeatherBusy
from planner.services import scenarios

from .helpers import calm, raw_route, straight


class FlakyWeather(FakeWeather):
    """Busy on the first call, like a spent per-minute budget."""

    def __init__(self):
        super().__init__(calm)
        self.busy = True

    def fetch(self, points, start, end):
        if self.busy:
            self.busy = False
            raise WeatherBusy(1)
        return super().fetch(points, start, end)


def test_records_every_scenario_and_waits_out_a_busy_weather_service(tmp_path, monkeypatch):
    def routes(via):
        return [raw_route(straight((40.0, -100.0), (40.0, -98.0)))]

    weather = FlakyWeather()
    waits = []
    monkeypatch.setattr(scenarios, "RECORDINGS", tmp_path)
    monkeypatch.setattr(views, "get_tomtom", lambda: FakeTomTom(routes))
    monkeypatch.setattr(views, "get_weather", lambda historical: weather)
    monkeypatch.setattr("planner.management.commands.record_scenarios.time.sleep", waits.append)

    call_command("record_scenarios")

    for scenario in scenarios.SCENARIOS:
        lines = (tmp_path / f"{scenario['id']}.ndjson").read_text().strip().split("\n")
        assert [json.loads(line)["type"] for line in lines] == [
            "routes",
            "assessment",
            "heatmap",
            "done",
        ]
    assert waits == [61]
