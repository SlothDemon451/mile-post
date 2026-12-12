from itertools import pairwise

import pytest
from hypothesis import given
from hypothesis import strategies as st

from planner.domain.checkpoints import place_checkpoints
from planner.domain.geometry import MILE_M


def miles(stretches):
    return [
        (round(s.at_m / MILE_M, 3), round(s.start_m / MILE_M, 3), round(s.end_m / MILE_M, 3))
        for s in stretches
    ]


def test_even_route_has_checkpoints_at_each_spacing_and_the_end():
    result = miles(place_checkpoints(100 * MILE_M, 25 * MILE_M))
    assert [at for at, _, _ in result] == [0, 25, 50, 75, 100]
    assert result[0][1:] == (0, 12.5)
    assert result[-1][1:] == (87.5, 100)


def test_remainder_gets_a_checkpoint_at_the_destination():
    result = miles(place_checkpoints(60 * MILE_M, 25 * MILE_M))
    assert [at for at, _, _ in result] == [0, 25, 50, 60]
    assert result[-1][1:] == (55, 60)


def test_route_shorter_than_spacing_has_two_checkpoints():
    result = miles(place_checkpoints(8 * MILE_M, 10 * MILE_M))
    assert [at for at, _, _ in result] == [0, 8]


@given(st.floats(1_000, 5_000_000), st.sampled_from([10, 25, 50]))
def test_stretches_tile_the_route(length_m, spacing_mi):
    stretches = place_checkpoints(length_m, spacing_mi * MILE_M)
    assert stretches[0].start_m == 0
    assert stretches[-1].end_m == length_m
    for prev, nxt in pairwise(stretches):
        assert prev.end_m == nxt.start_m
        assert nxt.at_m - prev.at_m > 1
    assert sum(s.end_m - s.start_m for s in stretches) == pytest.approx(length_m)
