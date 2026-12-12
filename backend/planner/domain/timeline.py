from collections.abc import Iterable
from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Timeline:
    """Elapsed driving time at known distances along a route."""

    distances_m: tuple[float, ...]
    seconds: tuple[float, ...]

    @classmethod
    def from_marks(
        cls, marks: Iterable[tuple[float, float]], total_m: float, total_s: float
    ) -> "Timeline":
        by_distance = {0.0: 0.0}
        for distance, seconds in marks:
            if 0 < distance < total_m:
                by_distance[float(distance)] = float(seconds)
        by_distance[float(total_m)] = float(total_s)

        distances = sorted(by_distance)
        seconds, latest = [], 0.0
        for d in distances:
            latest = min(max(latest, by_distance[d]), total_s)
            seconds.append(latest)
        return cls(tuple(distances), tuple(seconds))

    def seconds_at(self, distance_m: float) -> float:
        return float(np.interp(distance_m, self.distances_m, self.seconds))
