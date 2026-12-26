"""Preliminary climate and surface relief indicators. No land suitability claims."""

from datetime import datetime, timezone
from math import cos, radians, degrees, isfinite
from itertools import groupby
from . import providers

ELEVATION = "https://api.open-meteo.com/v1/elevation"


def exposure(records):
    def count(key, predicate):
        values = [r.get(key) for r in records]
        return None if None in values else sum(predicate(v) for v in values)

    low = count("ghi", lambda v: v < 3)
    spells = groupby(records, lambda r: (r.get("ghi") or 0) < 3)
    return dict(
        days=len(records),
        lowDays=low,
        longestLowRun=None
        if low is None
        else max((sum(1 for _ in group) for flag, group in spells if flag), default=0),
        hotDays=count("temp", lambda v: v >= 30),
        wetDays=count("rain", lambda v: v >= 20),
        overcastDays=count("cloud", lambda v: v >= 80),
    )


async def terrain(lat, lon, spacing):
    # Local tangent grid, rows from north to south. Spacing in metres.
    step = degrees(spacing / 6371000)
    positions = [
        (lat + i * step, (lon + j * step / cos(radians(lat)) + 180) % 360 - 180)
        for i in (2, 1, 0, -1, -2)
        for j in range(-2, 3)
    ]
    raw = await providers.fetch(
        ELEVATION,
        latitude=",".join(f"{x:.7f}" for x, _ in positions),
        longitude=",".join(f"{y:.7f}" for _, y in positions),
    )
    z = raw["elevation"]
    if len(z) != 25 or any(
        type(v) not in (float, int) or not isfinite(v) or not -500 <= v <= 9000
        for v in z
    ):
        raise ValueError("Incomplete elevation grid")
    grades = [
        100 * abs(z[i] - z[j]) / spacing
        for i in range(25)
        for j in (i + 1, i + 5)
        if j < 25 and (j == i + 5 or j % 5 != 0)
    ]
    return dict(
        elevations=z,
        spacing=spacing,
        relief=max(z) - min(z),
        maxGrade=max(grades),
        meanGrade=sum(grades) / len(grades),
        source="Copernicus DEM GLO-90 via Open-Meteo",
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
