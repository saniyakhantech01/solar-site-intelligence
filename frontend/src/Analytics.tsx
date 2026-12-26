import { Exposure, Terrain, Weather } from "./Weather";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import Chart from "./Chart";
import {
  type Site,
  type Key,
  type Row,
  keys,
  id,
  labels,
  fmt,
  category,
  csv,
  generation,
  point,
  request,
} from "./domain";
export function monsoon(s: Site, kw: number) {
  if (s.summary.ghi == null || s.typical.some((m) => m.ghi == null))
    return "June–September estimate unavailable due to missing irradiation.";
  const wet = s.typical.slice(5, 9).reduce((n, m) => n + m.ghi!, 0);
  const other = (s.summary.ghi - wet) / 8;
  const change = other > 0 ? 100 * (wet / 4 / other - 1) : null;
  return (
    "June–September · " +
    fmt(generation(kw, wet, 0.8), 0) +
    " kWh estimated." +
    (change == null
      ? ""
      : " Average monthly output is " +
        fmt(Math.abs(change)) +
        "% " +
        (change < 0 ? "lower" : "higher") +
        " than in the other eight months.")
  );
}

export function Assistant({
  sites,
  live,
  kw,
}: {
  sites: Site[];
  live: boolean;
  kw: number;
}) {
  const [q, ask] = useState("Why this score?");
  const health = useQuery({
    queryKey: ["ai"],
    queryFn: () => request<{ available: boolean }>("health/ai"),
    enabled: live,
  });
  const answer = useMutation({
    mutationFn: async () => {
      const match = q.match(/(\d+(?:\.\d+)?)\s*(mw|kw)/i);
      const size = match
        ? Number(match[1]) * (match[2].toLowerCase() === "mw" ? 1000 : 1)
        : kw;
      const topic = /monsoon|rain|generation|output|mw|kw|energy/i.test(q)
        ? "energy"
        : /land|grid|constraint|limit|verif|permit|flood/i.test(q)
          ? "limits"
          : /score|why|compare|rank|resource/i.test(q)
            ? "score"
            : "other";
      const fallback = {
        mode: "Data-backed explanation",
        reasons: sites.map((s) => {
          if (topic === "limits")
            return (
              s.name +
              " · " +
              Object.keys(s.feasibility).join(", ") +
              ": unverified."
            );
          if (topic === "other")
            return (
              s.name +
              " · This question is outside the verified analysis. Ask about score, generation or site limitations."
            );
          if (topic === "energy")
            return (
              s.name +
              " · At " +
              size +
              " kWp and PR 0.80, estimated output is " +
              fmt(generation(size, s.summary.ghi, 0.8), 0) +
              " kWh/year. " +
              monsoon(s, size)
            );
          return (
            s.name +
            " · " +
            category(s.score) +
            " (" +
            fmt(s.score) +
            "). " +
            s.parts
              .map((p) => p.label + " " + fmt(p.points) + " pts")
              .join(", ")
          );
        }),
        limitations: "Site feasibility unverified.",
        nextSteps:
          "Check terrain, title, flood risk, permits and grid capacity.",
        questions: "Are local measurements available?",
      };
      if (live && health.data?.available)
        return request<typeof fallback>("ai/chat", {
          sites: sites.map(point),
          kwp: kw,
          question: q,
        }).catch(() => fallback);
      return fallback;
    },
  });
  return (
    <section className="card">
      <h2>Research assistant</h2>
      <p>
        {health.data?.available
          ? "Local AI available"
          : "Local AI disconnected"}{" "}
        · Evidence covers scores, generation, monsoon and limitations only.
      </p>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          answer.mutate();
        }}
      >
        <input
          aria-label="Question"
          value={q}
          required
          maxLength={500}
          onChange={(e) => ask(e.target.value)}
        />
        <button className="primary" disabled={answer.isPending}>
          {answer.isPending ? "Checking…" : "Explain"}
        </button>
      </form>
      {answer.data && (
        <div aria-live="polite">
          <h3>{answer.data.mode}</h3>
          {answer.data.reasons.map((r, i) => (
            <p key={i}>{r}</p>
          ))}
          {answer.data.limitations} {answer.data.nextSteps}{" "}
          {answer.data.questions}
        </div>
      )}
    </section>
  );
}
export function Report({
  site: s,
  kw,
  live,
  save,
  saved,
}: {
  site: Site;
  kw: number;
  live: boolean;
  save: () => void;
  saved: boolean;
}) {
  const [metric, choose] = useState<Key>("ghi"),
    [year, change] = useState("Typical year");
  const prov = s.provenance;
  const daily = useQuery({
    queryKey: ["days", id(s), live],
    enabled: year === "Daily",
    queryFn: async () =>
      (
        await request<(Row & { date: string })[]>(
          "weather/history?" +
            new URLSearchParams(
              Object.entries(point(s)).map(([k, v]) => [k, String(v)]),
            ),
        )
      ).map((r) => ({
        ...r,
        period: r.date,
        daily: r.ghi,
        sunny: r.sun == null ? null : Number(r.sun >= prov.threshold),
      })),
  });
  const rows =
    year === "Typical year"
      ? s.typical
      : year === "Annual"
        ? s.years
        : year === "Daily"
          ? (daily.data ?? [])
          : s.months.filter((m) => m.period.startsWith(year));

  return (
    <>
      <div className="row">
        <h1>{s.name}</h1>
        <div className="actions">
          <button onClick={save}>{saved ? "Remove saved" : "Save site"}</button>
          <button onClick={() => window.print()}>
            <Printer />
            Print / PDF
          </button>
          <a href="#compare">Compare</a>
          <a className="primary" href="#finance">
            Project economics →
          </a>
        </div>
      </div>
      <p>
        {s.lat}°, {s.lon}° · Elevation {fmt(s.elevation)} m · {s.start}–{s.end}{" "}
        · {prov.provider}
      </p>
      <div className="metrics">
        <div className="feature">
          <small>Resource score / 100</small>
          <strong>{fmt(s.score)}</strong>
          {category(s.score)} · {fmt(prov.coverage.ghi, 4)}% GHI coverage
        </div>
        {keys.map((k) => (
          <div key={k}>
            <small>{labels[k]}</small>
            <strong>{fmt(s.summary[k])}</strong>
            {k === "ghi" || k === "sun" || k === "sunny" || k === "rain"
              ? "Annual average"
              : "Period mean"}
          </div>
        ))}
        <div>
          <small>Annual output · MWh</small>
          <strong>{fmt(generation(kw / 1000, s.summary.ghi, 0.8))}</strong>
          <a href="#calculator">{kw} kWp · PR 0.80 →</a>
        </div>
      </div>
      <section className="card">
        <div className="row">
          <h2>Historical weather</h2>
          <div className="actions">
            <select
              aria-label="Metric"
              value={metric}
              onChange={(e) => choose(e.target.value as Key)}
            >
              {keys.map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
            <select
              aria-label="Period"
              value={year}
              onChange={(e) => change(e.target.value)}
            >
              {[
                "Typical year",
                "Annual",
                "Daily",
                ...s.years.map((r) => r.period),
              ].map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <button disabled={!rows.length} onClick={() => csv(rows, s, year)}>
              <Download />
              CSV
            </button>
          </div>
        </div>
        {year === "Daily" && daily.isPending ? (
          <div className="loading" />
        ) : daily.error && year === "Daily" ? (
          daily.error.message
        ) : (
          <Chart
            line={year === "Daily"}
            rows={rows.map((r) => ({ period: r.period, value: r[metric] }))}
            label={labels[metric]}
          />
        )}
        <p>
          {monsoon(s, kw)} Fixed monsoon window, local timing varies. Missing
          observations leave gaps.
        </p>
        <details>
          <summary>View records and year-over-year change</summary>
          <div className="scroll">
            <table>
              <tbody>
                {rows.map((r, i) => {
                  const before = rows[i - 1]?.[metric];
                  return (
                    <tr key={r.period}>
                      <th>{r.period}</th>
                      <td>{fmt(r[metric])}</td>
                      {year === "Annual" && (
                        <td>
                          {before && r[metric] != null
                            ? fmt(100 * (r[metric]! / before - 1)) + "%"
                            : "—"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <div className="pair">
        <section className="card">
          <h2>Score evidence</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {["Factor", "Input", "0–100", "Weight", "Points"].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.parts.map((p) => (
                  <tr key={p.label}>
                    {[
                      p.label,
                      fmt(p.value, 4),
                      fmt(p.normalized),
                      Math.round(p.weight * 100) + "%",
                      fmt(p.points),
                    ].map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>GHI in kWh/m²/year · CV as fraction · Temperature in °C</p>
          <a href="#method">Methodology · {prov.version} →</a>
        </section>
        <section className="card">
          <h2>Data quality</h2>
          {prov.provider} · {prov.resolution}
          <p>
            {live ? "Retrieved" : "Generated"} {prov.timestamp} · Sunny day ≥{" "}
            {prov.threshold} h
          </p>
          {Object.entries(prov.coverage).map(([k, v]) => (
            <div className="row" key={k}>
              {labels[k as Key]} <b>{fmt(v, 4)}%</b>
            </div>
          ))}
        </section>
      </div>
      {live && (
        <div className="pair">
          <Terrain site={s} />
          <Exposure site={s} />
        </div>
      )}
      <section className="card">
        <h2>Site feasibility</h2>
        <p>
          Unverified · {Object.keys(s.feasibility).join(", ")}. Resource quality
          does not establish buildability.
        </p>
      </section>
      <Assistant sites={[s]} live={live} kw={kw} />
      <Weather site={s} kw={kw} />
    </>
  );
}
export function Compare({
  sites,
  kw,
  live,
  select,
}: {
  sites: Site[];
  kw: number;
  live: boolean;
  select: (s: Site) => void;
}) {
  const [ids, set] = useState(sites.slice(0, 3).map(id)),
    [sort, order] = useState(0),
    [asc, reverse] = useState(false);
  const names = [
    "Score",
    "Daily GHI",
    "Annual GHI",
    "Sun h",
    "Year CV",
    "Month CV",
    "MWh/y",
    "GHI %",
  ];
  const values = (s: Site) => [
    s.score,
    s.summary.daily,
    s.summary.ghi,
    s.summary.sun,
    s.parts[1].value,
    s.parts[2].value,
    generation(kw / 1000, s.summary.ghi, 0.8),
    s.provenance.coverage.ghi,
  ];
  const selected = sites
    .filter((s) => ids.includes(id(s)))
    .sort((a, b) => {
      const x = values(a)[sort],
        y = values(b)[sort];
      return x == null ? 1 : y == null ? -1 : (asc ? 1 : -1) * (x - y);
    });
  return (
    <>
      <h1>Compare locations</h1>
      <p>
        Select up to five · {sites[0]?.start}–{sites[0]?.end} · {kw} kWp · PR
        0.80
      </p>
      <div className="actions">
        {sites.map((s) => (
          <label key={id(s)}>
            <input
              type="checkbox"
              checked={ids.includes(id(s))}
              disabled={!ids.includes(id(s)) && ids.length >= 5}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...ids, id(s)]
                    : ids.filter((k) => k !== id(s)),
                )
              }
            />{" "}
            {s.name}
          </label>
        ))}
      </div>
      {selected.length < 2 ? (
        <p>
          Select at least two candidates from <a href="#map">Explore map</a>.
        </p>
      ) : (
        <>
          <section className="card">
            <h2>{names[sort]} · selected sites</h2>
            <Chart
              rows={selected.map((s) => ({
                period: s.name,
                value: values(s)[sort],
              }))}
              label={names[sort]}
            />
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Location</th>
                    {names.map((n, i) => (
                      <th key={n}>
                        <button
                          onClick={() => {
                            order(i);
                            reverse(i === sort ? !asc : false);
                          }}
                        >
                          {n}
                          {sort === i ? (asc ? " ↑" : " ↓") : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {selected.map((s) => (
                    <tr key={id(s)}>
                      <td>
                        <button onClick={() => select(s)}>{s.name}</button>
                      </td>
                      {values(s).map((x, i) => (
                        <td key={i}>{fmt(x, 3)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              GHI in kWh/m² · lower CV indicates greater consistency. All land
              and grid constraints unverified.
            </p>
            {selected.map((s) => (
              <p key={id(s)}>
                {s.name} · {category(s.score)} ·{" "}
                {s.parts
                  .map((p) => p.label + " " + fmt(p.points) + " pts")
                  .join(" / ")}
              </p>
            ))}
            <button onClick={() => window.print()}>Print / PDF</button>
          </section>
          <Assistant
            key={ids.join() + kw}
            sites={selected}
            live={live}
            kw={kw}
          />
        </>
      )}
    </>
  );
}
function ApiEstimate({
  kw,
  ghi,
  ratio,
}: {
  kw: number;
  ghi: number;
  ratio: number;
}) {
  const verify = useMutation({
    mutationFn: () =>
      request<{ kWh: number }>("energy/estimate", {
        kwp: kw,
        hours: ghi,
        ratio: ratio / 100,
      }),
  });
  return (
    <div>
      <button disabled={verify.isPending} onClick={() => verify.mutate()}>
        {verify.isPending ? "Checking…" : "Calculate with API"}
      </button>
      {verify.error && <p role="alert">{verify.error.message}</p>}
      {verify.data && (
        <p role="status">Server estimate · {fmt(verify.data.kWh)} kWh/year</p>
      )}
    </div>
  );
}
export function Calculator({
  live = false,
  s,
  kw,
  capacity,
}: {
  live?: boolean;
  s?: Site;
  kw: number;
  capacity: (n: number) => void;
}) {
  const [ratio, set] = useState(80),
    [ghi, edit] = useState(s?.summary.ghi ?? 0),
    [mw, unit] = useState(false);
  const output = generation(
    kw,
    ghi > 0 && ghi <= 8784 ? ghi : null,
    ratio / 100,
  );
  return (
    <>
      <h1>Energy calculator</h1>
      {!s && (
        <p>
          Use manual inputs below or{" "}
          <a href="#map">analyse a site to import irradiation →</a>
        </p>
      )}
      <p>
        {s?.name ?? "Manual input"} · Approximate horizontal irradiation model
      </p>
      <div className="pair">
        <section className="card">
          <div className="actions">
            {[100, 500, 1000, 5000, 10000].map((n) => (
              <button
                className={kw === n ? "primary" : ""}
                key={n}
                onClick={() => capacity(n)}
              >
                {n < 1000 ? n + " kWp" : n / 1000 + " MWp"}
              </button>
            ))}
          </div>
          <label>
            Capacity
            <input
              type="number"
              min=".001"
              value={kw / (mw ? 1000 : 1)}
              onChange={(e) => capacity(+e.target.value * (mw ? 1000 : 1))}
            />
          </label>
          <select
            aria-label="Capacity unit"
            value={Number(mw)}
            onChange={(e) => unit(!!+e.target.value)}
          >
            <option value="0">kWp</option>
            <option value="1">MWp</option>
          </select>
          <label>
            Annual GHI · kWh/m²
            <input
              type="number"
              value={ghi}
              onChange={(e) => edit(+e.target.value)}
            />
          </label>
          <label>
            Performance ratio %
            <input
              type="number"
              value={ratio}
              onChange={(e) => set(+e.target.value)}
            />
          </label>
          <label>
            Total losses % · included in PR
            <input
              type="number"
              value={100 - ratio}
              onChange={(e) => set(100 - +e.target.value)}
            />
          </label>
        </section>
        <section className="card">
          <h2>Estimated generation</h2>
          {output == null ? (
            "Enter positive capacity, GHI ≤ 8,784 and PR up to 100%."
          ) : (
            <>
              <strong className="big">{fmt(output, 0)} kWh</strong>
              <p>
                Annual estimate ·{" "}
                {s && ghi === s.summary.ghi
                  ? "site history"
                  : "manual irradiation"}
              </p>
              {live && (
                <ApiEstimate
                  key={[kw, ghi, ratio].join("/")}
                  {...{ kw, ghi, ratio }}
                />
              )}
              {Object.entries({
                "Daily average · kWh": output / 365,
                "Monthly average · kWh": output / 12,
                "Specific yield · kWh/kWp/year": output / kw,
                "Capacity factor · %": (100 * output) / (8760 * kw),
              }).map(([k, v]) => (
                <div className="row rank" key={k}>
                  {k}
                  <b>{fmt(v)}</b>
                </div>
              ))}
            </>
          )}
        </section>
      </div>
      <p>
        Capacity × equivalent peak sun hours × PR. Assumes 365 days, no tilt or
        orientation correction. Calculator overrides apply here only. Reports
        use PR 0.80.
      </p>
      {s && ghi === s.summary.ghi && output != null && (
        <>
          <section className="card">
            <h2>Historical generation range</h2>
            <p>
              Estimated annual output using each year's irradiation and the
              current system assumptions. This range is descriptive, not a
              production guarantee.
            </p>
            <Chart
              rows={s.years.map((r) => ({
                period: r.period,
                value: generation(kw, r.ghi, ratio / 100),
              }))}
              label="Annual output · kWh"
            />
          </section>
          <h2>Typical monthly generation</h2>
          <Chart
            rows={s.typical.map((m) => ({
              period: m.period,
              value: generation(kw, m.ghi, ratio / 100),
            }))}
            label="Monthly output · kWh"
          />
        </>
      )}
    </>
  );
}
