from planner.domain.geometry import cumulative_m
from planner.domain.timeline import Timeline
from planner.providers.tomtom import Place, RawRoute

DENVER = Place("Denver, CO", 39.74, -104.99)
CHICAGO = Place("Chicago, IL", 41.88, -87.63)


def straight(start, end, n=60):
    return [
        (start[0] + (end[0] - start[0]) * i / n, start[1] + (end[1] - start[1]) * i / n)
        for i in range(n + 1)
    ]


def raw_route(points, mph=55.0, roads=()):
    length = cumulative_m(points)[-1]
    duration = length / (mph * 0.44704)
    return RawRoute(
        tuple(points), length, duration, Timeline.from_marks([], length, duration), roads
    )


def calm(point, hour):
    return (10.0, 15.0, 0.0, 0.0)
