"""Explicit opt-in network smoke test. Uses POWER, archive, forecast and elevation requests."""

import os, pytest, asyncio
from app.providers import history


@pytest.mark.skipif(os.getenv("LIVE_TEST") != "1", reason="Network opt-in required")
def test_live(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    r, rows = asyncio.run(
        history(dict(name="Bhuj", lat=23.242, lon=69.666, start=2023, end=2023))
    )
    assert len(rows) == 365 and r["summary"]["ghi"] > 0 and r["summary"]["sun"] > 0


@pytest.mark.skipif(os.getenv("LIVE_TEST") != "1", reason="Network opt-in required")
def test_live_surface_and_forecast():
    from app.main import app
    from fastapi.testclient import TestClient

    with TestClient(app) as client:
        query = dict(lat=23.242, lon=69.666)
        assert (
            len(client.get("/api/v1/terrain", params=query).json()["elevations"]) == 25
        )
        outlook = client.get("/api/v1/weather/forecast", params=query).json()
        assert len(outlook["daily"]["sunshine_duration"]) == 16
        assert outlook["daily_units"]["shortwave_radiation_sum"] == "MJ/m²"
