from itertools import pairwise

from hypothesis import given
from hypothesis import strategies as st

from planner.domain.timeline import Timeline


def test_interpolates_between_marks():
    t = Timeline.from_marks([(1000, 100)], total_m=3000, total_s=400)
    assert t.seconds_at(500) == 50
    assert t.seconds_at(2000) == 250


def test_clamps_outside_the_route():
    t = Timeline.from_marks([], total_m=1000, total_s=100)
    assert t.seconds_at(-5) == 0
    assert t.seconds_at(5000) == 100


def test_ignores_out_of_order_and_duplicate_marks():
    t = Timeline.from_marks([(2000, 150), (1000, 200), (1000, 90)], total_m=3000, total_s=300)
    assert t.distances_m == tuple(sorted(t.distances_m))
    assert all(a <= b for a, b in pairwise(t.seconds))


def test_marks_a_hair_apart_do_not_break_interpolation():
    t = Timeline.from_marks([(2.2e-309, 1.0)], total_m=10_000, total_s=1_000)
    assert t.seconds_at(2.2e-313) <= t.seconds_at(1.0)


marks = st.lists(st.tuples(st.floats(0, 10_000), st.floats(0, 1_000)), max_size=20)


@given(marks, st.floats(0, 10_000), st.floats(0, 10_000))
def test_seconds_never_decrease_along_the_route(m, d1, d2):
    t = Timeline.from_marks(m, total_m=10_000, total_s=1_000)
    a, b = sorted((d1, d2))
    assert t.seconds_at(a) <= t.seconds_at(b)
