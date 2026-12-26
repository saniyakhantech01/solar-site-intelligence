import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CloudSun, RefreshCw, Mountain } from "lucide-react";
import { request, fmt, generation, type Point, type Site } from "./domain";
const Chart = lazy(() => import("./Chart"));
type Reading = number | null;
type Forecast = {
  timezone: string;
  current: {
    time: string;
    temperature_2m: Reading;
    relative_humidity_2m: Reading;
    shortwave_radiation: Reading;
    cloud_cover: Reading;
    wind_speed_10m: Reading;
  };
  hourly?: {
    time: string[];
    shortwave_radiation: Reading[];
    temperature_2m: Reading[];
    cloud_cover: Reading[];
  };
  daily: {
    sunrise: string[];
    sunset: string[];
    uv_index_max: Reading[];
    precipitation_probability_max: Reading[];
    time: string[];
    shortwave_radiation_sum: Reading[];
    temperature_2m_max: Reading[];
    temperature_2m_min: Reading[];
    sunshine_duration: Reading[];
    precipitation_sum: Reading[];
    wind_speed_10m_max: Reading[];
  };
};
export function Weather({ site, kw }: { site: Point; kw: number }) {
  const [expanded, expand] = useState(false);
  const [days, setDays] = useState(7),
    [index, inspect] = useState(0);
  const q = useQuery({
    queryKey: ["outlook", site.lat, site.lon],
    queryFn: () =>
      request<Forecast>(
        "weather/forecast?lat=" + site.lat + "&lon=" + site.lon,
      ),
    refetchInterval: 900000,
    staleTime: 600000,
  });
  const c = q.data?.current,
    d = q.data?.daily;
  const rows =
    d?.time.slice(0, days).map((date, i) => {
      const mj = d.shortwave_radiation_sum[i],
        sun = d.sunshine_duration?.[i];
      const ghi = mj == null ? null : mj / 3.6;
      return {
        date,
        sunrise: d.sunrise?.[i]?.slice(11),
        sunset: d.sunset?.[i]?.slice(11),
        uv: d.uv_index_max?.[i],
        chance: d.precipitation_probability_max?.[i],
        ghi,
        hours: sun == null ? null : sun / 3600,
        output: generation(kw, ghi, 0.8),
        rain: d.precipitation_sum?.[i],
        wind: d.wind_speed_10m_max?.[i],
        lo: d.temperature_2m_min?.[i],
        hi: d.temperature_2m_max[i],
      };
    }) ?? [];
  const total =
    rows.length === days && rows.every((x) => x.output != null)
      ? rows.reduce((n, x) => n + x.output!, 0)
      : null;
  const selected = rows[index] ?? rows[0];
  const hourly = q.data?.hourly;
  const hours =
    hourly?.time.flatMap((t, i) =>
      t.startsWith(selected?.date + "T")
        ? [
            {
              period: t.slice(11),
              value: hourly.shortwave_radiation[i],
              temp: hourly.temperature_2m[i],
              cloud: hourly.cloud_cover[i],
            },
          ]
        : [],
    ) ?? [];
  const best =
    total == null
      ? null
      : rows.reduce((a, b) => (a.output! >= b.output! ? a : b));
  return (
    <section className="card weather">
      <div className="row">
        <div>
          <small>
            <CloudSun /> OPEN-METEO · LOCAL TIME
          </small>
          <h2>{site.name} outlook</h2>
        </div>
        <select
          aria-label="Forecast length"
          value={days}
          onChange={(e) => {
            setDays(+e.target.value);
            inspect(0);
          }}
        >
          {[3, 7, 16].map((n) => (
            <option value={n} key={n}>
              {n} days
            </option>
          ))}
        </select>
        <button disabled={q.isFetching} onClick={() => q.refetch()}>
          <RefreshCw />
          {q.isFetching ? "Updating…" : "Refresh"}
        </button>
      </div>
      {q.isPending && (
        <div className="loading" role="status">
          Requesting forecast…
        </div>
      )}
      {q.error && (
        <p role="alert">
          Weather unavailable. {q.error.message}{" "}
          {c && "Showing last successful response."}
        </p>
      )}
      {c && (
        <>
          <p>
            Model time {c.time.replace("T", " ")} · {q.data?.timezone} ·{" "}
            {fmt(c.temperature_2m)} °C · {fmt(c.cloud_cover)}% cloud ·{" "}
            {fmt(c.relative_humidity_2m)}% humidity · {fmt(c.wind_speed_10m)}{" "}
            m/s wind
          </p>
          <div className="row">
            <b>Current irradiance · {fmt(c.shortwave_radiation)} W/m²</b>
            <b>
              {days}-day estimate · {fmt(total, 0)} kWh
            </b>
          </div>
          <p>
            Forecast available for {rows.length} of {days} requested days.{" "}
            {best
              ? "Highest estimated output · " +
                best.date +
                " · " +
                fmt(best.output, 0) +
                " kWh"
              : "Full-period estimate unavailable."}{" "}
            Updated {new Date(q.dataUpdatedAt).toLocaleString()}. Longer-range
            forecasts carry more uncertainty.
          </p>
          <div className="outlook selectable">
            {rows.map((x, i) => (
              <button
                key={x.date}
                aria-pressed={selected === x}
                onClick={() => inspect(i)}
              >
                <b>{x.date.slice(5)}</b>
                <div className="sunwell">
                  <div
                    style={{
                      height:
                        (x.ghi == null
                          ? 0
                          : (100 * x.ghi) /
                            Math.max(1, ...rows.map((y) => y.ghi ?? 0))) + "%",
                    }}
                  />
                </div>
                <b>{fmt(x.ghi, 1)}</b>
                <span>{fmt(x.hours, 1)} h</span>
              </button>
            ))}
          </div>
          <p>
            Daily horizontal irradiation (kWh/m²) and sunshine hours · {kw} kWp
            at PR 0.80 · includes today’s full day.
          </p>
          {selected && (
            <div className="dayfocus">
              <small>SELECTED DAY · {selected.date}</small>
              <h3>{fmt(selected.output, 0)} kWh estimated</h3>
              <p>
                {fmt(selected.lo, 1)}–{fmt(selected.hi, 1)} °C · sunrise{" "}
                {selected.sunrise ?? "—"} · sunset {selected.sunset ?? "—"} · UV
                max {fmt(selected.uv, 1)} · rain chance{" "}
                {fmt(selected.chance, 0)}%
              </p>
              {hours.length > 0 && (
                <details onToggle={(e) => expand(e.currentTarget.open)}>
                  <summary>Hourly irradiance, temperature and cloud</summary>
                  {expanded && (
                    <Suspense fallback="Loading chart…">
                      <Chart rows={hours} label="Irradiance W/m²" />
                    </Suspense>
                  )}
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Local hour</th>
                          <th>W/m²</th>
                          <th>°C</th>
                          <th>Cloud %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hours.map((h, i) => (
                          <tr key={i}>
                            <th>{h.period}</th>
                            <td>{fmt(h.value)}</td>
                            <td>{fmt(h.temp)}</td>
                            <td>{fmt(h.cloud)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
            </div>
          )}
          <details open>
            <summary>Daily weather and generation estimates</summary>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Local date",
                      "Low °C",
                      "High °C",
                      "Rain mm",
                      "Peak wind m/s",
                      "Output kWh",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.date}>
                      <th>{x.date}</th>
                      {[x.lo, x.hi, x.rain, x.wind, x.output].map((v, i) => (
                        <td key={i}>{fmt(v, 1)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
type Surface = {
  elevations: number[];
  spacing: number;
  meanGrade: number;
  maxGrade: number;
  relief: number;
  source: string;
  timestamp: string;
};
export function Terrain({ site }: { site: Site }) {
  const [step, set] = useState(250);
  const q = useQuery({
    queryKey: ["terrain", site.lat, site.lon, step],
    queryFn: () =>
      request<Surface>(
        "terrain?lat=" + site.lat + "&lon=" + site.lon + "&spacing=" + step,
      ),
    staleTime: 86400000,
  });
  const d = q.data;
  return (
    <section className="card">
      <small>
        <Mountain /> TERRAIN RECONNAISSANCE
      </small>
      <div className="row">
        <h2>Surface elevation</h2>
        <select
          aria-label="Survey width"
          value={step}
          onChange={(e) => set(+e.target.value)}
        >
          {[100, 250, 500, 1000].map((n) => (
            <option value={n} key={n}>
              {n * 4} m square
            </option>
          ))}
        </select>
      </div>
      {q.isPending && <p role="status">Sampling 25 elevations…</p>}
      {q.error && (
        <p role="alert">
          Terrain unavailable.{" "}
          <button onClick={() => q.refetch()}>Retry</button>
        </p>
      )}
      {d && (
        <>
          <div className="relief">
            {d.elevations.map((v, i) => (
              <div
                key={i}
                style={{
                  backgroundColor:
                    "rgba(34,168,118," +
                    (0.07 +
                      (0.32 * (v - Math.min(...d.elevations))) /
                        Math.max(1, d.relief)) +
                    ")",
                }}
              >
                {fmt(v, 1)}
              </div>
            ))}
          </div>
          <p>
            North ↑ · metres above sea level · centre outlined · {step} m
            spacing
          </p>
          <div className="row">
            <b>Relief {fmt(d.relief)} m</b>
            <b>Mean grade {fmt(d.meanGrade)}%</b>
            <b>Max grade {fmt(d.maxGrade)}%</b>
          </div>
          <p>
            {d.source} · 90 m resolution · {d.timestamp.slice(0, 10)}. Grades
            compare adjacent samples along 40 horizontal and vertical segments.
            Surface heights may include trees or buildings. Verify ground slope
            by survey.
          </p>
        </>
      )}
    </section>
  );
}
export function Exposure({ site }: { site: Site }) {
  const e = site.exposure;
  if (!e) return null;
  return (
    <section className="card">
      <small>HISTORICAL EXPOSURE · {fmt(e.days)} DAYS</small>
      <h2>Weather stress indicators</h2>
      {(
        [
          ["GHI below 3 kWh/m²", e.lowDays],
          ["Daily mean at least 30 °C", e.hotDays],
          ["Rainfall at least 20 mm", e.wetDays],
          ["Cloud cover at least 80%", e.overcastDays],
        ] as const
      ).map(([label, v]) => (
        <div className="stress" key={label}>
          <div className="row">
            <span>{label}</span>
            <b>
              {v == null
                ? "Incomplete"
                : fmt(v) + " days · " + fmt((100 * v) / e.days, 1) + "%"}
            </b>
          </div>
          {v != null && <progress value={v} max={e.days} />}
        </div>
      ))}
      <p>
        Longest run below 3 kWh/m² · {fmt(e.longestLowRun)} days. These
        screening thresholds describe historical conditions only. Any missing
        day suppresses the affected indicator.
      </p>
    </section>
  );
}
