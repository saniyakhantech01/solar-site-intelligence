from fastapi.testclient import TestClient
from app.main import app
from app import providers
from app.screening import exposure

client = TestClient(app)


def test_weather_exposure_and_gaps():
    rows = [dict(ghi=v, temp=30, rain=20, cloud=80) for v in (2, 1, 3, 0, 1, 2)]
    assert exposure(rows) == dict(
        days=6, lowDays=5, longestLowRun=3, hotDays=6, wetDays=6, overcastDays=6
    )
    rows[1]["ghi"] = None
    result = exposure(rows)
    assert (
        result["lowDays"] is None
        and result["longestLowRun"] is None
        and result["hotDays"] == 6
    )


def test_elevation_grid(monkeypatch):
    async def fetch(url, **params):
        lat = params["latitude"].split(",")
        assert len(lat) == 25 and float(lat[0]) > float(lat[-1])
        assert float(lat[12]) == 25
        return {"elevation": [(i % 5) * 10 for i in range(25)]}

    monkeypatch.setattr(providers, "fetch", fetch)
    result = client.get("/api/v1/terrain?lat=25&lon=72&spacing=100").json()
    assert (
        result["meanGrade"] == 5 and result["maxGrade"] == 10 and result["relief"] == 40
    )
    assert client.get("/api/v1/terrain?lat=25&lon=72&spacing=0").status_code == 422


def test_partial_surface_is_not_flat(monkeypatch):
    async def fetch(*a, **kw):
        return {"elevation": [None] * 25}

    monkeypatch.setattr(providers, "fetch", fetch)
    assert client.get("/api/v1/terrain?lat=25&lon=72").status_code == 502


def test_global_lookup_and_outlook(monkeypatch):
    async def fetch(url, **params):
        if url == providers.GEO:
            assert "countryCode" not in params
            return {"results": [{"name": "Test"}]}
        assert (
            params["wind_speed_unit"] == "ms"
            and "sunshine_duration" in params["daily"]
            and params["forecast_days"] == 16
            and "shortwave_radiation" in params["hourly"]
        )
        return {"timezone": "test"}

    monkeypatch.setattr(providers, "fetch", fetch)
    assert (
        client.get("/api/v1/locations/search?q=test&country=ALL").json()[0]["name"]
        == "Test"
    )
    assert (
        client.get("/api/v1/weather/forecast?lat=25&lon=72").json()["timezone"]
        == "test"
    )


def test_active_methodology(monkeypatch):
    monkeypatch.setenv("WEIGHTS", "[0.4,0.3,0.2,0.1]")
    active = client.get("/api/v1/methodology").json()
    assert active["weights"][0] == 0.4
    assert active["scales"][1] == [0.12, 0]
