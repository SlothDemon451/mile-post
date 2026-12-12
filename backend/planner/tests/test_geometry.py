import pytest

from planner.domain.geometry import (
    cumulative_m,
    haversine_m,
    min_distance_m,
    offset_point,
    overlap_fraction,
    point_at,
)
from planner.domain.lattice import snap

LINE = [(40.0, -100.0 + i * 0.01) for i in range(101)]


def test_haversine_one_degree_of_latitude():
    assert haversine_m((40.0, -100.0), (41.0, -100.0)) == pytest.approx(111_195, rel=1e-3)


def test_cumulative_starts_at_zero_and_grows():
    cum = cumulative_m(LINE)
    assert cum[0] == 0
    assert cum[-1] == pytest.approx(haversine_m(LINE[0], LINE[-1]), rel=1e-4)


def test_point_at_middle_of_line():
    cum = cumulative_m(LINE)
    lat, lon = point_at(LINE, cum, cum[-1] / 2)
    assert lat == pytest.approx(40.0)
    assert lon == pytest.approx(-99.5, abs=1e-6)


def test_offset_point_is_perpendicular_at_requested_distance():
    p = offset_point((40.0, -100.0), (40.0, -99.0), 0.5, 10_000, side=1)
    assert haversine_m(p, (40.0, -99.5)) == pytest.approx(10_000, rel=0.01)
    assert p[0] > 40.0


def test_min_distance_to_parallel_line():
    d = min_distance_m([(40.045, -99.5)], LINE)
    assert d[0] == pytest.approx(5_004, rel=0.01)


def test_overlap_with_itself_is_full():
    assert overlap_fraction(LINE, LINE) == pytest.approx(1.0)


def test_overlap_with_parallel_line_five_km_away_is_zero():
    parallel = [(40.045, lon) for _, lon in LINE]
    assert overlap_fraction(parallel, LINE) == 0.0


def test_overlap_counts_the_shared_part():
    north_leg = [(40.0 + i * 0.01, -99.5) for i in range(1, 51)]
    candidate = LINE[:51] + north_leg
    expected = cumulative_m(LINE[:51])[-1] / cumulative_m(candidate)[-1]
    assert overlap_fraction(candidate, LINE) == pytest.approx(expected, abs=0.03)


def test_snap_to_lattice():
    assert snap((41.7934, -107.2381)) == (41.80, -107.25)


def test_max_distance_skips_far_segments_but_keeps_near_ones_exact():
    far_and_near = [(40.045, -99.5), (45.0, -99.5)]
    d = min_distance_m(far_and_near, LINE, max_m=10_000)
    assert d[0] == pytest.approx(5_004, rel=0.01)
    assert d[1] > 10_000
