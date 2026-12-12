import math
from bisect import bisect_right
from collections.abc import Sequence
from typing import Literal

import numpy as np

LatLon = tuple[float, float]

EARTH_RADIUS_M = 6_371_008.8
M_PER_DEG = EARTH_RADIUS_M * math.pi / 180
MILE_M = 1609.344
OVERLAP_SAMPLE_M = 1500
DISTANCE_CHUNK = 128


def haversine_m(a: LatLon, b: LatLon) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(h))


def cumulative_m(points: Sequence[LatLon]) -> list[float]:
    p = np.radians(np.asarray(points, dtype=float))
    lat, lon = p[:, 0], p[:, 1]
    h = (
        np.sin(np.diff(lat) / 2) ** 2
        + np.cos(lat[:-1]) * np.cos(lat[1:]) * np.sin(np.diff(lon) / 2) ** 2
    )
    segments = 2 * EARTH_RADIUS_M * np.arcsin(np.sqrt(h))
    return np.concatenate(([0.0], np.cumsum(segments))).tolist()


def point_at(points: Sequence[LatLon], cum: Sequence[float], distance_m: float) -> LatLon:
    d = min(max(distance_m, 0.0), cum[-1])
    i = min(bisect_right(cum, d) - 1, len(points) - 2)
    span = cum[i + 1] - cum[i]
    f = 0.0 if span == 0 else (d - cum[i]) / span
    (lat1, lon1), (lat2, lon2) = points[i], points[i + 1]
    return (lat1 + (lat2 - lat1) * f, lon1 + (lon2 - lon1) * f)


def offset_point(
    a: LatLon, b: LatLon, fraction: float, offset_m: float, side: Literal[1, -1]
) -> LatLon:
    """Point `fraction` of the way from a to b, moved `offset_m` to the left (1) or right (-1)."""
    lat = a[0] + (b[0] - a[0]) * fraction
    lon = a[1] + (b[1] - a[1]) * fraction
    kx = math.cos(math.radians(lat)) * M_PER_DEG
    dx, dy = (b[1] - a[1]) * kx, (b[0] - a[0]) * M_PER_DEG
    norm = math.hypot(dx, dy)
    nx, ny = -dy / norm, dx / norm
    return (lat + side * ny * offset_m / M_PER_DEG, lon + side * nx * offset_m / kx)


def resample(points: Sequence[LatLon], step_m: float) -> list[LatLon]:
    pts = np.asarray(points, dtype=float)
    cum = np.asarray(cumulative_m(pts))
    keep = np.concatenate(([True], np.diff(cum) > 0))
    pts, cum = pts[keep], cum[keep]
    if cum[-1] == 0:
        return [tuple(pts[0])]
    n = max(math.ceil(cum[-1] / step_m), 1)
    ds = np.linspace(0, cum[-1], n + 1)
    return list(zip(np.interp(ds, cum, pts[:, 0]), np.interp(ds, cum, pts[:, 1]), strict=True))


def min_distance_m(
    points: Sequence[LatLon], line: Sequence[LatLon], max_m: float = math.inf
) -> np.ndarray:
    """Distance in metres from each point to the nearest segment of `line`.

    Segments outside each chunk's bounding box padded by `max_m` are skipped, so points
    farther than `max_m` from the line may get `inf`.
    """
    pts = np.asarray(points, dtype=float)
    seg = np.asarray(line, dtype=float)
    a, b = (seg[:-1], seg[1:]) if len(seg) > 1 else (seg, seg)
    seg_lo, seg_hi = np.minimum(a, b), np.maximum(a, b)
    out = np.full(len(pts), np.inf)

    for start in range(0, len(pts), DISTANCE_CHUNK):
        p = pts[start : start + DISTANCE_CHUNK]
        aa, bb = a, b
        if math.isfinite(max_m):
            widest = math.cos(math.radians(min(np.abs(p[:, 0]).max(), 89.0)))
            pad = np.array([max_m / M_PER_DEG, max_m / (M_PER_DEG * widest)])
            lo, hi = p.min(axis=0) - pad, p.max(axis=0) + pad
            near = np.all((seg_hi >= lo) & (seg_lo <= hi), axis=1)
            if not near.any():
                continue
            aa, bb = a[near], b[near]
        out[start : start + len(p)] = _segment_distances(p, aa, bb)
    return out


def _segment_distances(p: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    # Equirectangular projection around the points; accurate at corridor scale.
    scale = np.array([M_PER_DEG, M_PER_DEG * math.cos(math.radians(p[:, 0].mean()))])
    result = np.full(len(p), np.inf)
    step = max(1, 1_000_000 // len(p))
    for i in range(0, len(a), step):
        pp, aa, bb = p * scale, a[i : i + step] * scale, b[i : i + step] * scale
        ab = bb - aa
        length_sq = (ab**2).sum(axis=1)
        length_sq[length_sq == 0] = 1.0
        ap = pp[:, None, :] - aa[None, :, :]
        t = np.clip((ap * ab[None]).sum(axis=2) / length_sq, 0.0, 1.0)
        closest = aa[None] + t[..., None] * ab[None]
        d = np.sqrt(((pp[:, None, :] - closest) ** 2).sum(axis=2)).min(axis=1)
        result = np.minimum(result, d)
    return result


def overlap_fraction(
    candidate: Sequence[LatLon], existing: Sequence[LatLon], tolerance_m: float = 800
) -> float:
    """Share of the candidate's length that runs within `tolerance_m` of `existing`."""
    samples = resample(candidate, OVERLAP_SAMPLE_M)
    distances = min_distance_m(samples, resample(existing, OVERLAP_SAMPLE_M), max_m=tolerance_m)
    return float((distances <= tolerance_m).mean())
