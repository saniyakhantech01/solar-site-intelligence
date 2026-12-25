from app.analytics import *
import random, math, pathlib

out = pathlib.Path("../frontend/public")
sites = []
for i, (name, state, lat, lon, base, wet) in enumerate(
    [
        ("Jaisalmer", "Rajasthan", 26.9157, 70.9083, 5.97, 0.85),
        ("Bhuj", "Gujarat", 23.242, 69.666, 5.77, 1.42),
        ("Bikaner", "Rajasthan", 28.0229, 73.3119, 5.84, 1.1),
        ("Pune", "Maharashtra", 18.52, 73.857, 5.48, 2.05),
        ("Kurnool", "Andhra Pradesh", 15.828, 78.037, 5.65, 1.46),
    ]
):
    rng = random.Random(i)
    rows = []
    for day in days(2016, 2025):
        d = date.fromisoformat(day)
        summer = math.cos((d.timetuple().tm_yday - 154) * 2 * math.pi / 365)
        rain = wet * rng.uniform(0.25, 1.8) if 6 <= d.month <= 9 else 0
        ghi = max(0.1, base + summer - rain + rng.gauss(0, 0.57))
        values = [
            ghi,
            ghi * 1.48,
            26 + 8 * summer - rain + rng.gauss(0, 2),
            rain * rng.random() * 7,
            min(100, 15 + rain * 23 + rng.random() * 16),
            rng.uniform(1, 6),
        ]
        rows.append(
            dict(date=day, **dict(zip(UNITS, map(lambda x: round(x, 2), values))))
        )
    sites.append(
        analyse(
            dict(name=name, state=state, lat=lat, lon=lon, start=2016, end=2025),
            rows,
            "Synthetic demo · seed " + str(i),
        )
    )
    (out / (name + ".json")).write_text(json.dumps(rows, separators=(",", ":")))
payload = json.dumps(sites, separators=(",", ":"))
(out / "demo.json").write_text(payload)
(pathlib.Path(__file__).parent / "app/demo.json").write_text(payload)
