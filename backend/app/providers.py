import os, asyncio, httpx, sqlite3, time, json, math
from contextlib import closing
from .analytics import analyse, days, mean, VERSION, THRESHOLD

CACHE_PATH = "/tmp/history.sqlite" if os.getenv("VERCEL") == "1" else "history.sqlite"
gate = asyncio.Semaphore(3)
NASA = "https://power.larc.nasa.gov/api/temporal/daily/point"
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
FORECAST = "https://api.open-meteo.com/v1/forecast"
GEO = "https://geocoding-api.open-meteo.com/v1/search"
GHI = "ALLSKY_SFC_SW_DWN"


async def fetch(url, **params):
    async with gate, httpx.AsyncClient(timeout=25) as client:
        for attempt in range(2):
            try:
                r = await client.get(url, params=params)
                r.raise_for_status()
                return r.json()
            except httpx.HTTPStatusError as e:
                if e.response.status_code < 500 or attempt:
                    raise
            except httpx.TransportError:
                if attempt:
                    raise
            await asyncio.sleep(0.75)


def radiation(v, unit, fill=-999):
    if v is None or v in (-999, fill):
        return None
    u = unit.lower().replace(" ", "").replace("-", "")
    if "day" not in u and "/d" not in u:
        raise ValueError("Daily flux expected")
    if u.startswith("mj/"):
        v /= 3.6
    elif not u.startswith(("kwh/", "kwhr/")):
        raise ValueError("Unexpected POWER units")
    return v if math.isfinite(v) and v >= 0 else None


def keyed(d, k):
    if len(set(d["time"])) != len(d["time"]):
        raise ValueError("Duplicate dates")
    return dict(zip(d["time"], d[k], strict=True))


async def history(site):
    key = json.dumps(
        [
            VERSION,
            THRESHOLD,
            os.getenv("WEIGHTS"),
            {k: v for k, v in site.items() if k != "name"},
        ],
        sort_keys=True,
    )
    with closing(sqlite3.connect(CACHE_PATH)) as db:
        db.execute(
            "create table if not exists results(id text primary key,t real,data text)"
        )
        hit = db.execute(
            "select data from results where id=? and t>?", (key, time.time() - 86400)
        ).fetchone()
    if hit:
        report, records = json.loads(hit[0])
        report.update(site)
        return report, records
    a, b = site["start"], site["end"]
    coords = dict(latitude=site["lat"], longitude=site["lon"])
    power = await fetch(
        NASA,
        **coords,
        start=f"{a}0101",
        end=f"{b}1231",
        parameters=GHI,
        community="RE",
        format="JSON",
        **{"time-standard": "UTC"},
    )
    g = power["properties"]["parameter"][GHI]
    unit = power["parameters"][GHI]["units"]
    records = []
    elevation = None
    for y in range(a, b + 1, 5):
        end = min(b, y + 4)
        try:
            w = await fetch(
                ARCHIVE,
                **coords,
                start_date=f"{y}-01-01",
                end_date=f"{end}-12-31",
                models="era5",
                timezone="GMT",
                daily="temperature_2m_mean,precipitation_sum,sunshine_duration",
                hourly="cloud_cover,wind_speed_10m",
                wind_speed_unit="ms",
            )
            elevation = w.get("elevation")
            t, r, s = [
                keyed(w["daily"], k)
                for k in (
                    "temperature_2m_mean",
                    "precipitation_sum",
                    "sunshine_duration",
                )
            ]
            c, v = [keyed(w["hourly"], k) for k in ("cloud_cover", "wind_speed_10m")]
        except httpx.HTTPError:
            t = r = s = c = v = {}
        for day in days(y, end):

            def hourly(data):
                vals = [data.get(f"{day}T{i:02}:00") for i in range(24)]
                return None if None in vals else round(mean(vals), 3)

            records.append(
                dict(
                    date=day,
                    ghi=radiation(
                        g.get(day.replace("-", "")),
                        unit,
                        power["header"].get("fill_value", -999),
                    ),
                    temp=t.get(day),
                    rain=r.get(day),
                    sun=None if s.get(day) == None else round(s[day] / 3600, 4),
                    cloud=hourly(c),
                    wind=hourly(v),
                )
            )
    report = analyse(site, records, "NASA POWER + Open-Meteo ERA5 · UTC", elevation)
    report["provenance"]["rawUnit"] = unit
    if not report["provenance"]["missing"]:
        with closing(sqlite3.connect(CACHE_PATH)) as db:
            db.execute("delete from results where t<?", (time.time() - 86400,))
            db.execute(
                "insert or replace into results values(?,?,?)",
                (key, time.time(), json.dumps([report, records])),
            )
            db.commit()
    return report, records
