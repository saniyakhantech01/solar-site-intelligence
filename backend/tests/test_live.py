"""Explicit opt-in network smoke test. One POWER and one archive request."""

import os, pytest, asyncio
from app.providers import history


@pytest.mark.skipif(os.getenv("LIVE_TEST") != "1", reason="Network opt-in required")
def test_live(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    r, rows = asyncio.run(
        history(dict(name="Bhuj", lat=23.242, lon=69.666, start=2023, end=2023))
    )
    assert len(rows) == 365 and r["summary"]["ghi"] > 0 and r["summary"]["sun"] > 0
