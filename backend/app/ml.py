"""Rolling one-day-ahead GHI backtest. Run from backend/."""

from pathlib import Path
import json, sys, joblib
from datetime import date, timedelta
import numpy as np
from sklearn.linear_model import LinearRegression
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error, r2_score


def run(path, source):
    rows = json.loads(Path(path).read_text())
    dates = [date.fromisoformat(r["date"]) for r in rows]
    y = np.array([r["ghi"] for r in rows], float)
    if (
        len(y) < 1095
        or not np.isfinite(y).all()
        or any(b - a != timedelta(days=1) for a, b in zip(dates, dates[1:]))
    ):
        raise ValueError("Need at least 1095 consecutive complete daily values")

    def features(t):
        phase = 2 * np.pi * dates[t].timetuple().tm_yday / 365.2425
        return [
            np.sin(phase),
            np.cos(phase),
            y[t - 1],
            y[t - 7],
            y[t - 365],
            y[t - 7 : t].mean(),
            y[t - 30 : t].mean(),
        ]

    X = np.array([features(t) for t in range(365, len(y))])
    cut = int(len(y) * 0.7)
    val = int(len(y) * 0.85)
    periods = dict(train=[365, cut], validation=[cut, val], test=[val, len(y)])
    meta = dict(
        version="day-ahead-1",
        source=source,
        unit="kWh/m²/day",
        features=["sin", "cos", "lag1", "lag7", "lag365", "mean7", "mean30"],
        periods={
            k: [str(dates[a]), str(dates[b - 1])] for k, (a, b) in periods.items()
        },
    )
    climate = [
        np.mean([v for d, v in zip(dates[:cut], y[:cut]) if d.month == m])
        for m in range(1, 13)
    ]
    models = {
        "Linear": LinearRegression(),
        "Forest": RandomForestRegressor(
            n_estimators=80, min_samples_leaf=4, random_state=21, n_jobs=1
        ),
        "Boost": GradientBoostingRegressor(random_state=21),
    }
    for model in models.values():
        model.fit(X[: cut - 365], y[365:cut])
    for name, (a, b) in list(periods.items())[1:]:
        pred = {
            "Monthly baseline": [climate[d.month - 1] for d in dates[a:b]],
            "Seasonal naive": y[a - 365 : b - 365],
        }
        pred.update({k: m.predict(X[a - 365 : b - 365]) for k, m in models.items()})
        meta[name] = {
            k: {
                "MAE": round(float(mean_absolute_error(y[a:b], v)), 4),
                "RMSE": round(float(root_mean_squared_error(y[a:b], v)), 4),
                "R2": round(float(r2_score(y[a:b], v)), 4) if np.ptp(y[a:b]) else None,
            }
            for k, v in pred.items()
        }
    joblib.dump((models, meta, climate), "models.joblib")
    Path("metrics.json").write_text(json.dumps(meta, indent=2) + "\n")
    return meta


if __name__ == "__main__":
    print(run(*sys.argv[1:])["test"])
