import base64
import math

import numpy as np
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from planner.domain.geometry import min_distance_m
from planner.domain.heatmap import FRAMES, build_grid, encode_layers
from planner.domain.risk import Conditions, classify

DENVER_CHICAGO = [(39.74 + i * 0.0214, -104.99 + i * 0.1736) for i in range(101)]


def decode(grid, layers, name):
    raw = np.frombuffer(base64.b64decode(layers[name]), dtype=np.uint8)
    return raw.reshape(FRAMES, grid.rows, grid.cols)


@pytest.mark.parametrize("budget", [150, 300])
def test_grid_fits_the_cell_budget(budget):
    grid = build_grid([DENVER_CHICAGO], max_cells=budget)
    assert budget * 0.5 <= len(grid.cells) <= budget


def test_kept_cells_are_inside_the_corridor():
    grid = build_grid([DENVER_CHICAGO], max_cells=300, buffer_km=50)
    distances = min_distance_m(grid.cells, DENVER_CHICAGO)
    assert distances.max() <= 50_000


def test_cell_index_points_at_the_cell_centre():
    grid = build_grid([DENVER_CHICAGO], max_cells=300)
    for (lat, lon), i in zip(grid.cells, grid.index, strict=True):
        row, col = divmod(i, grid.cols)
        assert lat == pytest.approx(grid.south + (row + 0.5) * grid.step_deg)
        assert lon == pytest.approx(grid.west + (col + 0.5) * grid.step_deg)


def test_separate_routes_do_not_fill_the_gap_between_them():
    north = [(45.0, -100.0 + i * 0.05) for i in range(41)]
    south = [(40.0, -100.0 + i * 0.05) for i in range(41)]
    grid = build_grid([north, south], max_cells=300)
    assert not any(42.0 < lat < 43.0 for lat, _ in grid.cells)


conditions = st.builds(
    Conditions,
    wind_mph=st.floats(0, 90),
    gust_mph=st.none(),
    rain_in_hr=st.floats(0, 3),
    snow_in_hr=st.floats(0, 6),
)


@settings(max_examples=50)
@given(conditions, st.floats(0, 80_000))
def test_encoded_risk_keeps_the_level(c, load):
    grid = build_grid([DENVER_CHICAGO], max_cells=150)
    frames = [[c] * len(grid.cells)] * FRAMES
    risk = decode(grid, encode_layers(grid, frames, load), "risk")
    row, col = divmod(grid.index[0], grid.cols)
    assert math.floor(risk[0, row, col] / 50) == classify(c, load).level


def test_mask_marks_corridor_known_and_unknown_cells():
    grid = build_grid([DENVER_CHICAGO], max_cells=150)
    calm = Conditions(5, None, 0, 0)
    frames = [[calm] * len(grid.cells)] * FRAMES
    frames[3] = [None] * len(grid.cells)
    mask = decode(grid, encode_layers(grid, frames, 20_000), "mask")
    row, col = divmod(grid.index[0], grid.cols)
    assert mask[0, row, col] == 255
    assert mask[3, row, col] == 128
    assert (mask[0] == 0).sum() == grid.rows * grid.cols - len(grid.cells)


def test_raw_layers_are_scaled_and_clamped():
    grid = build_grid([DENVER_CHICAGO], max_cells=150)
    c = Conditions(wind_mph=40, gust_mph=None, rain_in_hr=0.5, snow_in_hr=9)
    layers = encode_layers(grid, [[c] * len(grid.cells)] * FRAMES, 0)
    row, col = divmod(grid.index[0], grid.cols)
    assert decode(grid, layers, "wind")[0, row, col] == 120
    assert decode(grid, layers, "rain")[0, row, col] == 60
    assert decode(grid, layers, "snow")[0, row, col] == 254
