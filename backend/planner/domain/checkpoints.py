from dataclasses import dataclass
from itertools import pairwise


@dataclass(frozen=True)
class Stretch:
    at_m: float
    start_m: float
    end_m: float


def place_checkpoints(length_m: float, spacing_m: float) -> list[Stretch]:
    """Checkpoints every `spacing_m` plus one at the destination.

    Each checkpoint covers the road halfway to its neighbours, so the stretches tile the route.
    """
    positions = []
    k = 0
    while k * spacing_m < length_m - 1:
        positions.append(k * spacing_m)
        k += 1
    positions.append(length_m)

    bounds = [0.0, *((a + b) / 2 for a, b in pairwise(positions)), length_m]
    return [Stretch(p, bounds[i], bounds[i + 1]) for i, p in enumerate(positions)]
