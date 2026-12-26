import os, time, logging, json, asyncio, httpx
from collections import deque
from datetime import date
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator, ConfigDict
from . import providers as api, assistant, analytics as calc
from .region import grid
from . import screening

app = FastAPI(title="SolarSite Intelligence")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
prefix = "/api/v1"
calls = deque()


@app.middleware("http")
async def limit(request, call_next):
    now = time.monotonic()
    while calls and calls[0] < now - 60:
        calls.popleft()
    cost = (
        13
        if request.url.path.endswith("/region")
        else 5
        if request.url.path.endswith(("/compare", "/chat", "/explain"))
        else 1
    )
    if len(calls) + cost > 60:
        return JSONResponse({"detail": "Server busy. Retry in one minute."}, 429)
    calls.extend([now] * cost)
    logging.getLogger("uvicorn.error").info(
        json.dumps({"path": request.url.path, "cost": cost})
    )
    return await call_next(request)


async def failed(request, exc):
    return JSONResponse(
        {"detail": "Source unavailable or unexpected provider data. Retry later."}, 502
    )


for error in (httpx.HTTPError, KeyError, ValueError, TypeError):
    app.add_exception_handler(error, failed)

last = date.today().year - 1


class Site(BaseModel):
    name: str = Field("Selected point", max_length=80)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    start: int = Field(last - 9, ge=1984)
    end: int = Field(last, le=last)

    @model_validator(mode="after")
    def period(self):
        if not 0 <= self.end - self.start < 10:
            raise ValueError("Select 1–10 complete years")
        return self


class Region(Site):
    radius: float = Field(gt=0, le=500)


class Batch(BaseModel):
    sites: list[Site] = Field(min_length=1, max_length=5)


class Chat(Batch):
    question: str = Field(max_length=500)
    kwp: float = Field(1000, gt=0, le=1e9)


class Plant(BaseModel):
    kwp: float = Field(gt=0, le=1e9)
    hours: float = Field(ge=0, le=8784)
    ratio: float = Field(0.8, gt=0, le=1)


class Report(Site):
    model_config = ConfigDict(extra="allow")
    summary: dict[str, float | None]
    score: float | None = Field(ge=0, le=100)
    parts: list[dict]
    provenance: dict
    months: list[dict]
    years: list[dict]


@app.get(prefix + "/health")
def health():
    return {"status": "ok"}


@app.get(prefix + "/health/ai")
async def ai():
    return {"available": await assistant.available()}


@app.get(prefix + "/locations/search")
async def search(
    q: str = Query(min_length=2, max_length=100),
    country: str = Query("IN", pattern="^([A-Z]{2}|ALL)$"),
):
    return (
        await api.fetch(
            api.GEO,
            name=q,
            count=10,
            **({} if country == "ALL" else {"countryCode": country}),
        )
    ).get("results", [])


@app.get(prefix + "/weather/forecast")
async def forecast(site: Site = Query()):
    return await api.fetch(
        api.FORECAST,
        latitude=site.lat,
        longitude=site.lon,
        timezone="auto",
        current="temperature_2m,cloud_cover,wind_speed_10m,relative_humidity_2m,shortwave_radiation",
        wind_speed_unit="ms",
        daily="shortwave_radiation_sum,temperature_2m_max,temperature_2m_min,sunshine_duration,precipitation_sum,wind_speed_10m_max,precipitation_probability_max,sunrise,sunset,uv_index_max",
        hourly="shortwave_radiation,temperature_2m,cloud_cover",
        forecast_days=16,
    )


@app.get(prefix + "/weather/history")
async def records(site: Site = Query()):
    return (await api.history(site.model_dump()))[1]


@app.post(prefix + "/analysis/location")
async def location(site: Site) -> Report:
    report, rows = await api.history(site.model_dump())
    return Report(**report, exposure=screening.exposure(rows))


@app.post(prefix + "/analysis/compare")
async def compare(batch: Batch) -> list[Report]:
    if len({(s.start, s.end) for s in batch.sites}) != 1:
        raise HTTPException(422, "Periods differ")
    return await asyncio.gather(*(location(s) for s in batch.sites))


@app.post(prefix + "/analysis/region")
async def region(r: Region) -> list[Report]:
    sites = [
        Site(name=f"{x}, {y}", lat=x, lon=y, start=r.start, end=r.end)
        for x, y in grid(r.lat, r.lon, r.radius)
    ]
    return sorted(
        await asyncio.gather(*(location(s) for s in sites)),
        key=lambda a: a.score if a.score != None else -1,
        reverse=True,
    )


@app.post(prefix + "/energy/estimate")
def estimate(p: Plant):
    return {"kWh": calc.energy(p.kwp, p.hours, p.ratio)}


@app.post(prefix + "/ai/chat")
@app.post(prefix + "/ai/explain")
async def chat(c: Chat):
    sites = [s.model_dump() for s in await compare(c)]
    try:
        return await assistant.explain(sites, c.question, c.kwp)
    except ValueError:
        raise HTTPException(422, "Check plant size")


@app.get(prefix + "/methodology")
def method():
    return dict(
        version=calc.VERSION,
        factors=calc.FACTORS,
        sunnyHours=calc.THRESHOLD,
        weights=calc.configured_weights(),
        scales=calc.SCALES,
    )


@app.get(prefix + "/data-sources")
def sources():
    return [api.NASA, api.ARCHIVE, api.GEO, api.FORECAST, screening.ELEVATION]


@app.get(prefix + "/terrain")
async def surface(
    lat: float = Query(ge=-85, le=85),
    lon: float = Query(ge=-180, le=180),
    spacing: int = Query(250, ge=100, le=1000),
):
    return await screening.terrain(lat, lon, spacing)
