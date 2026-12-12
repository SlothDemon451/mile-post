from .geometry import LatLon

LATTICE_STEP = 0.05


def snap(point: LatLon, step: float = LATTICE_STEP) -> LatLon:
    lat, lon = point
    return (round(round(lat / step) * step, 2), round(round(lon / step) * step, 2))
