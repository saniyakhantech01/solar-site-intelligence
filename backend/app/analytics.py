from datetime import date, timedelta, datetime, timezone
from statistics import mean, pstdev
from math import isfinite
from collections import defaultdict
import os, json

VERSION = "resource-1.0"
UNITS = dict(ghi="kWh/m²", sun="h", temp="°C", rain="mm", cloud="%", wind="m/s")
FACTORS = ["Annual GHI", "Yearly CV", "Monthly CV", "Temperature"]
LIMITS = [
    "Land cover",
    "Slope",
    "Protected areas",
    "Flood exposure",
    "Access",
    "Road distance",
    "Transmission",
    "Land rights",
]
THRESHOLD = float(os.getenv("SUN_HOURS", "6"))
if not 0 < THRESHOLD <= 24:
    raise ValueError("SUN_HOURS")


def days(start, end):
    d = date(start, 1, 1)
    while d.year <= end:
        yield d.isoformat()
        d += timedelta(days=1)


def energy(kwp, hours, ratio=0.8):
    if not (0 < kwp <= 1e9 and 0 <= hours <= 8784 and 0 < ratio <= 1):
        raise ValueError("Invalid system")
    return round(kwp * hours * ratio, 2)


def cv(values):
    return pstdev(values) / mean(values) if mean(values) > 0 else None


SCALES = [(1200, 2300), (0.12, 0), (0.45, 0), (40, 20)]


def configured_weights():
    return json.loads(os.getenv("WEIGHTS", "[0.6,0.2,0.1,0.1]"))


def score(metrics, weights=None):
    if weights is None:
        weights = configured_weights()
    if (
        len(weights) != 4
        or any(not 0 <= w <= 1 for w in weights)
        or abs(sum(weights) - 1) > 1e-8
    ):
        raise ValueError("Invalid weights")
    parts = []
    for label, x, w, (low, high) in zip(
        FACTORS,
        metrics,
        weights,
        SCALES,
        strict=True,
    ):
        if x is not None and not isfinite(x):
            raise ValueError("Invalid measurement")
        n = (
            None
            if x is None
            else round(100 * min(1, max(0, (x - low) / (high - low))), 3)
        )
        parts.append(
            dict(
                label=label,
                value=x,
                weight=w,
                normalized=n,
                points=None if n is None else round(n * w, 3),
            )
        )
    total = None if None in metrics else round(sum(p["points"] for p in parts), 1)
    return total, parts


def aggregate(rows):
    out = {}
    for key in UNITS:
        v = [r.get(key) for r in rows]
        out[key] = (
            None
            if None in v
            else round(sum(v) if key in ("ghi", "rain", "sun") else mean(v), 3)
        )
    out["daily"] = None if out["ghi"] is None else round(out["ghi"] / len(rows), 3)
    out["sunny"] = (
        None if out["sun"] is None else sum(r["sun"] >= THRESHOLD for r in rows)
    )
    return out


def analyse(site, records, source, elevation=None):
    groups = defaultdict(list)
    rows = {}
    for r in records:
        if r["date"] in rows:
            raise ValueError("Duplicate date")
        rows[r["date"]] = r
    full = []
    for d in days(site["start"], site["end"]):
        r = rows.get(d, {"date": d})
        full.append(r)
        for k in (d[:4], d[:7]):
            groups[k].append(r)
    by = {k: aggregate(v) for k, v in sorted(groups.items())}
    years = [dict(period=k, **v) for k, v in by.items() if len(k) == 4]
    months = [dict(period=k, **v) for k, v in by.items() if len(k) == 7]

    def average(items):
        return {
            k: round(mean(i[k] for i in items), 4)
            if all(i[k] != None for i in items)
            else None
            for k in years[0]
            if k != "period"
        }

    typical = [dict(period=f"{i + 1:02}", **average(months[i::12])) for i in range(12)]
    summary = average(years)
    summary["daily"] = aggregate(full)["daily"]
    annual = summary["ghi"]
    metrics = [
        annual,
        cv([x["ghi"] for x in years]) if annual and len(years) > 1 else None,
        cv([x["daily"] for x in typical]) if annual else None,
        aggregate(full)["temp"],
    ]
    total, parts = score(metrics)
    coverage = {
        k: round(100 * sum(r.get(k) != None for r in full) / len(full), 4)
        for k in UNITS
    }
    return dict(
        **site,
        elevation=elevation,
        summary=summary,
        years=years,
        months=months,
        typical=typical,
        score=total,
        parts=parts,
        feasibility={k: "Unverified" for k in LIMITS},
        provenance=dict(
            provider=source,
            coordinates=[site["lat"], site["lon"]],
            resolution="Synthetic points"
            if source.startswith("Synthetic")
            else "POWER solar 1° × 1° · ERA5 0.25°",
            period=[site["start"], site["end"]],
            timestamp=datetime.now(timezone.utc).isoformat(),
            units=UNITS,
            coverage=coverage,
            missing=[k for k in UNITS if summary[k] is None],
            version=VERSION,
            threshold=THRESHOLD,
        ),
    )
