import base64
import math
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from .geometry import M_PER_DEG, LatLon, min_distance_m, resample
from .risk import Conditions, risk_index

FRAMES = 49  # hours 0..48 after departure
MIN_STEP_DEG = 0.1
COARSE_STEP_DEG = 0.25

# Byte encoding per layer: value * scale, clamped below 255.
RISK_SCALE = 50
WIND_SCALE = 3
RAIN_SCALE = 120
SNOW_SCALE = 60
MASK_KNOWN = 255
MASK_UNKNOWN = 128


@dataclass(frozen=True)
class Grid:
    west: float
    south: float
    step_deg: float
    cols: int
    rows: int
    cells: tuple[LatLon, ...]  # centres of the cells inside the corridor
    index: tuple[int, ...]  # row-major position of each cell, row 0 at the south edge


def build_grid(lines: Sequence[Sequence[LatLon]], max_cells: int, buffer_km: float = 50) -> Grid:
    buffer_m = buffer_km * 1000
    lats = [p[0] for line in lines for p in line]
    lons = [p[1] for line in lines for p in line]
    mid_lat = math.radians((min(lats) + max(lats)) / 2)
    pad_lat = buffer_m / M_PER_DEG
    pad_lon = buffer_m / (M_PER_DEG * math.cos(mid_lat))
    south, north = min(lats) - pad_lat, max(lats) + pad_lat
    west, east = min(lons) - pad_lon, max(lons) + pad_lon

    # Measure the corridor on a coarse grid, start at the step that fits the budget,
    # then coarsen until it does.
    coarse = _corridor_cells(lines, west, south, east, north, COARSE_STEP_DEG, buffer_m)
    area_deg2 = len(coarse.cells) * COARSE_STEP_DEG**2
    step = max(MIN_STEP_DEG, math.sqrt(area_deg2 / max_cells))

    while True:
        grid = _corridor_cells(lines, west, south, east, north, step, buffer_m)
        if len(grid.cells) <= max_cells:
            return grid
        step *= 1.05


def _corridor_cells(lines, west, south, east, north, step, buffer_m) -> Grid:
    cols = math.ceil((east - west) / step)
    rows = math.ceil((north - south) / step)
    r, c = np.mgrid[0:rows, 0:cols]
    centres = np.column_stack(
        [(south + (r.ravel() + 0.5) * step), (west + (c.ravel() + 0.5) * step)]
    )
    sample_m = max(2000.0, step * M_PER_DEG / 4)
    nearest = np.min(
        [min_distance_m(centres, resample(line, sample_m), max_m=buffer_m) for line in lines],
        axis=0,
    )
    keep = np.flatnonzero(nearest <= buffer_m)
    return Grid(
        west=west,
        south=south,
        step_deg=step,
        cols=cols,
        rows=rows,
        cells=tuple((float(lat), float(lon)) for lat, lon in centres[keep]),
        index=tuple(int(i) for i in keep),
    )


def encode_layers(
    grid: Grid, frames: Sequence[Sequence[Conditions | None]], load_lb: float
) -> dict[str, str]:
    shape = (FRAMES, grid.rows * grid.cols)
    layers = {name: np.zeros(shape, dtype=np.uint8) for name in ("risk", "wind", "rain", "snow")}
    mask = np.zeros(shape, dtype=np.uint8)

    for f, frame in enumerate(frames):
        for i, conditions in zip(grid.index, frame, strict=True):
            if conditions is None:
                mask[f, i] = MASK_UNKNOWN
                continue
            mask[f, i] = MASK_KNOWN
            layers["risk"][f, i] = math.floor(risk_index(conditions, load_lb) * RISK_SCALE)
            layers["wind"][f, i] = _byte(conditions.wind_mph * WIND_SCALE)
            layers["rain"][f, i] = _byte(conditions.rain_in_hr * RAIN_SCALE)
            layers["snow"][f, i] = _byte(conditions.snow_in_hr * SNOW_SCALE)

    layers["mask"] = mask
    return {name: base64.b64encode(data.tobytes()).decode("ascii") for name, data in layers.items()}


def _byte(value: float) -> int:
    return min(round(value), 254)
