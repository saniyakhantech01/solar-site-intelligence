import asyncio
import pytest, httpx
from fastapi.testclient import TestClient
from app.main import app
from app import analytics as a, providers as p, assistant
from app.region import grid

c = TestClient(app)
url = "/api/v1/"
point = dict(lat=25, lon=76, start=2024, end=2025, name="Sample")


def test_units():
    assert p.radiation(18, "MJ/m^2/day") == 5
    assert p.radiation(4, "kW-hr/m^2/day") == 4
    assert p.radiation(-999, "kWh/m²/day") is None
    with pytest.raises(ValueError):
        p.radiation(5, "W/m²")


def test_annual_and_missing():
    rows = [dict(date=d, ghi=5, temp=28, sun=6) for d in a.days(2024, 2025)]
    r = a.analyse(point, rows, "Test")
    assert r["years"][0]["ghi"] == 1830 and r["summary"]["sunny"] == 365.5
    assert r["score"] and r["summary"]["rain"] is None
    with pytest.raises(ValueError):
        a.analyse(point, rows + [rows[0]], "Test")
    r = a.analyse(point, rows[1:], "Test")
    assert r["score"] is None and 99 < r["provenance"]["coverage"]["ghi"] < 100
    assert r["years"][1]["ghi"] == 1825


def test_scores():
    assert a.score([2300, 0, 0, 20])[0] == 100
    assert a.score([1100, 0.2, 0.5, 45])[0] == 0
    assert a.score([2300, None, 0, 20])[0] is None
    for weights in ([1, 1, 0, 0], [-1, 2, 0, 0], []):
        with pytest.raises(ValueError):
            a.score([1] * 4, weights)


def test_grid():
    pts = grid(23.3, 72.6, 200)
    assert len(pts) == len({(int(x), int(y)) for x, y in pts}) <= 13
    assert grid(23.3, 72.6, 1) == [(23.3, 72.6)]


def test_routes():
    for bad in [dict(lat=99), dict(lon=-181), dict(start=2015), dict(end=2099)]:
        assert c.post(url + "analysis/location", json=point | bad).status_code == 422
    assert c.post(url + "energy/estimate", json=dict(kwp=1000, hours=1800)).json() == {
        "kWh": 1440000
    }
    assert c.get(url + "demo/analysis").status_code == 404


def test_timeout(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)

    async def timeout(*args, **kw):
        raise httpx.ReadTimeout("slow")

    monkeypatch.setattr(p, "fetch", timeout)
    assert c.post(url + "analysis/location", json=point).status_code == 502


def test_recorded_shape_mock(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("AI_PROVIDER", raising=False)

    async def mock(url, **kwargs):
        if url == p.NASA:
            return dict(
                header={},
                parameters={p.GHI: dict(units="MJ/m^2/day")},
                properties=dict(parameter={p.GHI: {"20240101": 18}}),
            )
        return dict(
            daily=dict(
                time=["2024-01-01"],
                sunshine_duration=[21600],
                precipitation_sum=[2],
                temperature_2m_mean=[24],
            ),
            hourly=dict(time=[], wind_speed_10m=[], cloud_cover=[]),
        )

    monkeypatch.setattr(p, "fetch", mock)
    r = c.post(url + "analysis/location", json=point).json()
    assert r["score"] == None and r["provenance"]["missing"]
    row = c.get(url + "weather/history", params=point).json()[0]
    assert row["sun"] == 6 and row["ghi"] == 5
    assert (
        c.post(url + "ai/chat", json=dict(sites=[point], question="5 MWp")).json()[
            "mode"
        ]
        == "Data-backed explanation"
    )


def test_cache_and_comparison(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    dates = list(a.days(2024, 2025))
    seen = []

    async def fetch(url, **kwargs):
        seen.append(url)
        if url == p.NASA:
            return dict(
                header={},
                parameters={p.GHI: dict(units="kW-hr/m^2/day")},
                properties=dict(
                    parameter={p.GHI: {d.replace("-", ""): 5 for d in dates}}
                ),
            )
        return dict(
            daily=dict(
                time=dates,
                sunshine_duration=[25200] * len(dates),
                precipitation_sum=[0] * len(dates),
                temperature_2m_mean=[30] * len(dates),
            ),
            hourly=dict(
                time=[f"{d}T{h:02}:00" for d in dates for h in range(24)],
                wind_speed_10m=[3] * 24 * len(dates),
                cloud_cover=[20] * 24 * len(dates),
            ),
        )

    monkeypatch.setattr(p, "fetch", fetch)
    r = c.post(url + "analysis/location", json=point).json()
    assert r["summary"]["sun"] == 2558.5 and r["score"] > 0
    renamed = c.post(
        url + "analysis/location", json=point | dict(name="Different label")
    ).json()
    assert renamed["name"] == "Different label" and len(seen) == 2
    assert (
        c.post(
            url + "analysis/compare", json=dict(sites=[point, point | dict(start=2025)])
        ).status_code
        == 422
    )
    assert (
        c.post(url + "analysis/region", json=point | dict(radius=501)).status_code
        == 422
    )


def test_ai_only_selects_evidence(monkeypatch):
    async def yes():
        return True

    async def malicious(*args, **kwargs):
        return httpx.Response(
            200,
            json={"message": {"content": '{"indices":[444],"invention":"free land"}'}},
        )

    monkeypatch.setattr(assistant, "available", yes)
    monkeypatch.setattr(httpx.AsyncClient, "post", malicious)
    site = a.analyse(
        point, [dict(date=d, ghi=5, temp=25) for d in a.days(2024, 2025)], "Test"
    )
    result = asyncio.run(assistant.explain([site], "5 MWp", 1000))
    assert "5000 kWp" in str(result) and "free land" not in str(result)
    assert result["mode"] == "Data-backed explanation"
