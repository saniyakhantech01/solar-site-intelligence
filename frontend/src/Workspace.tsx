import { useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Search,
  Download,
  Radio,
  RefreshCw,
  Sun,
  MapPinned,
} from "lucide-react";
import {
  fmt,
  downloadCsv,
  point,
  id,
  request,
  type Site,
  type Point,
  generation,
} from "./domain";
import { Weather } from "./Weather";

export function useHealth() {
  return useQuery({
    queryKey: ["api-health"],
    queryFn: async () => {
      const data = await request<{ status: string }>("health");
      if (data.status !== "ok") throw Error("Unexpected service response");
      return true;
    },
    staleTime: 60000,
  });
}
type Place = {
  latitude: number;
  longitude: number;
  name: string;
  admin1?: string;
  country: string;
  id: number;
};
type Props = {
  initial: Point;
  kw: number;
  sites: Site[];
  select: (s: Site) => void;
  add: (s: Site[]) => void;
  capacity: (n: number) => void;
};
export function LiveHome({ initial, kw, sites, select, add, capacity }: Props) {
  const [p, pick] = useState(point(initial)),
    [q, set] = useState(""),
    [global, world] = useState(false);
  const search = useMutation({
    mutationFn: () =>
      request<Place[]>(
        "locations/search?q=" +
          encodeURIComponent(q.trim()) +
          "&country=" +
          (global ? "ALL" : "IN"),
      ),
  });
  const run = useMutation({
    mutationFn: () => request<Site>("analysis/location", point(p)),
    onSuccess: select,
  });
  const health = useHealth();
  const latest = useQuery({
    queryKey: ["resource", id(p)],
    queryFn: () => request<Site>("analysis/location", point(p)),
    staleTime: 3600000,
    enabled: health.isSuccess,
    refetchOnWindowFocus: false,
  });
  const profile = latest.data;
  useEffect(() => {
    if (profile) add([profile]);
  }, [profile]);

  const year = new Date().getFullYear() - 1;
  return (
    <>
      <section className="hero livehero">
        <div className="copy">
          <small>
            <i /> SOLAR RESOURCE ATLAS　/　{global ? "GLOBAL" : "INDIA"}
          </small>
          <h1>
            Find better locations for <em>solar energy.</em>
          </h1>
          <p>
            Search for a site, inspect its weather record and compare the output
            of a proposed plant.
          </p>
          <form
            className="finder"
            onSubmit={(e) => {
              e.preventDefault();
              search.mutate();
            }}
          >
            <input
              required
              aria-label="Find city or district"
              placeholder="City or district"
              value={q}
              onChange={(e) => {
                set(e.target.value);
                search.reset();
              }}
            />
            <button
              className="primary"
              disabled={q.trim().length < 2 || search.isPending}
            >
              <Search />
              {search.isPending ? "Searching…" : "Find"}
            </button>
          </form>
          <label>
            <input
              type="checkbox"
              checked={global}
              onChange={(e) => {
                world(e.target.checked);
                search.reset();
              }}
            />{" "}
            Search worldwide
          </label>
          {search.error && <p role="alert">{search.error.message}</p>}
          {search.data?.length === 0 && (
            <p>No matches. Try a nearby town or pick coordinates on the map.</p>
          )}
          {search.data && (
            <div className="places">
              {search.data.map((place) => (
                <button
                  key={place.id}
                  onClick={() => {
                    pick({
                      ...p,
                      name: place.name,
                      lat: place.latitude,
                      lon: place.longitude,
                    });
                    search.reset();
                    set(place.name);
                    run.reset();
                  }}
                >
                  {[place.name, place.admin1, place.country]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  ↘
                </button>
              ))}
            </div>
          )}
          <div className="actions">
            <a href="#map">
              <MapPinned /> Explore Map
            </a>
            <a href="#finance">Project economics ↗</a>
          </div>
        </div>
        <div className="photo">
          <span>
            FIELD VIEW ·{" "}
            <a href="https://www.pexels.com/photo/15751124/">M. Stebnicki ↗</a>
          </span>
        </div>
      </section>
      {health.isError && (
        <div className="card" role="alert">
          Backend unreachable. Check the API deployment and allowed origin. No
          sample data has been substituted.{" "}
          <button onClick={() => health.refetch()}>Retry connection</button>
        </div>
      )}
      <section className="card proposal">
        <div>
          <small>SELECTED POINT</small>
          <h2>{p.name}</h2>
          {p.lat}°, {p.lon}°
        </div>
        <label>
          History
          <select
            value={p.end === year ? p.end - p.start + 1 : "saved"}
            onChange={(e) =>
              pick({
                ...p,
                start: year - Number(e.target.value) + 1,
                end: year,
              })
            }
          >
            {p.end !== year && (
              <option value="saved" disabled>
                {p.start}–{p.end}
              </option>
            )}
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {year - n + 1}–{year}
              </option>
            ))}
          </select>
        </label>
        <label>
          Plant size · kWp
          <input
            type="number"
            value={kw}
            min={1}
            max={1e9}
            onChange={(e) => capacity(+e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={
            latest.isFetching ||
            kw <= 0 ||
            kw > 1e9 ||
            run.isPending ||
            (!!q.trim() && q !== p.name)
          }
          onClick={() => (profile ? select(profile) : run.mutate())}
        >
          {run.isPending || latest.isFetching
            ? "Retrieving records…"
            : profile
              ? "Open full report"
              : "Analyse location"}{" "}
          <ArrowUpRight />
        </button>
        {!!q.trim() && q !== p.name && (
          <p role="status">Select a search result above or clear the search.</p>
        )}
        {run.error && <p role="alert">{run.error.message}</p>}
      </section>
      {latest.isPending && health.isSuccess && (
        <p role="status">Loading historical solar and climate records…</p>
      )}
      {latest.error && (
        <p role="alert">
          Historical record unavailable. {latest.error.message}
        </p>
      )}
      {profile && (
        <section className="resource">
          <div className="row">
            <div>
              <small>
                HISTORICAL RESOURCE · {profile.start}–{profile.end}
              </small>
              <h2>
                {profile.name} · {fmt(kw)} kWp
              </h2>
            </div>
            <button
              disabled={kw <= 0}
              onClick={() => {
                add([profile]);
                location.hash = "finance";
              }}
            >
              Estimate project costs →
            </button>
          </div>
          <div className="metrics">
            {Object.entries({
              "Resource / 100": profile.score,
              "Daily GHI · kWh/m²": profile.summary.daily,
              "Annual output · MWh": generation(
                kw / 1000,
                profile.summary.ghi,
                0.8,
              ),
              "Sunshine · h/year": profile.summary.sun,
              "Coverage · %": profile.provenance.coverage.ghi,
            }).map(([label, v]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{fmt(v)}</strong>
              </div>
            ))}
          </div>
          <p>
            {profile.provenance.provider} · {profile.provenance.resolution} · PR
            80% · retrieved {profile.provenance.timestamp.slice(0, 10)}
          </p>
        </section>
      )}
      <div className="pair">
        <Weather site={p} kw={kw} />
        <section className="card">
          <small>SEASONAL PROFILE · MONTHLY KWH</small>
          {profile && (
            <div className="seasonbars">
              {profile.typical.map((m) => (
                <div key={m.period}>
                  <span>
                    {new Date(2000, Number(m.period) - 1, 1).toLocaleString(
                      "en",
                      { month: "short" },
                    )}
                  </span>
                  <progress
                    max={Math.max(...profile.typical.map((t) => t.ghi ?? 0), 1)}
                    value={m.ghi ?? 0}
                  />
                  <b>{fmt(generation(kw, m.ghi, 0.8), 0)}</b>
                </div>
              ))}
            </div>
          )}
          <small>REPORTS & SAVED SITES</small>
          <div className="row">
            <h2>Candidate sites · {sites.length}</h2>
            <a href="#screen">Screen sites →</a>
          </div>
          {sites.length === 0 ? (
            <>
              <p>
                Start with the selected point above. To find alternatives
                nearby, choose a radius on the map and run a regional sample.
              </p>
              <a className="primary" href="#map">
                Sample a region
              </a>
            </>
          ) : (
            sites.slice(0, 5).map((s) => (
              <div className="row rank" key={id(s)}>
                <button onClick={() => select(s)}>{s.name}</button>
                <span>
                  {s.start}–{s.end}
                </span>
                <b>{fmt(s.score)} / 100</b>
              </div>
            ))
          )}
          <p>
            Open-Meteo / GeoNames search · NASA POWER solar resource · ERA5
            history. Scores require at least two complete years.
          </p>
        </section>
      </div>
      {sites.length > 0 && (
        <Screen
          {...{ sites, kw, capacity, select, add }}
          initial={initial}
          live
        />
      )}
    </>
  );
}
export function evaluate(
  s: Site,
  kw: number,
  pr: number,
  min: number,
  target: number,
  cv: number,
) {
  const mwh = generation(kw / 1000, s.summary.ghi, pr / 100);
  const yearly = s.parts[1].value;
  const gaps = [];
  if (s.score === null || mwh === null || yearly == null)
    return { s, mwh, reason: "Incomplete evidence", pass: false };
  if (s.score < min) gaps.push("Score");
  if (mwh < target) gaps.push("Output");
  if (yearly * 100 > cv) gaps.push("Variability");
  return {
    s,
    mwh,
    pass: !gaps.length,
    reason: gaps.length ? gaps.join(" · ") : "Meets criteria",
  };
}
export function Screen({
  sites,
  initial,
  kw,
  capacity,
  select,
  add,
  live,
}: Props & { live: boolean }) {
  const [min, score] = useState(70),
    [target, energy] = useState(0),
    [cv, variability] = useState(12),
    [pr, ratio] = useState(80),
    [only, show] = useState(false),
    [sort, order] = useState("Score");
  const base = sites.find((s) => id(s) === id(initial)) ?? sites[0];
  const group = sites.filter(
    (s) =>
      s.start === base.start &&
      s.end === base.end &&
      s.provenance.version === base.provenance.version &&
      s.provenance.threshold === base.provenance.threshold &&
      s.parts.every((p, i) => p.weight === base.parts[i]?.weight),
  );
  const rows = group
    .map((s) => evaluate(s, kw, pr, min, target, cv))
    .sort((a, b) =>
      sort === "Score"
        ? (b.s.score ?? -1) - (a.s.score ?? -1)
        : sort === "Energy"
          ? (b.mwh ?? -1) - (a.mwh ?? -1)
          : (a.s.parts[1].value ?? Infinity) - (b.s.parts[1].value ?? Infinity),
    );
  const passing = rows.filter((r) => r.pass);
  const visible = only ? passing : rows;
  const refresh = useMutation({
    mutationFn: () =>
      request<Site[]>("analysis/compare", {
        sites: visible.slice(0, 5).map((r) => point(r.s)),
      }),
    onSuccess: add,
  });
  function download() {
    const header = [
      "Location",
      "Latitude",
      "Longitude",
      "Period",
      "Provider",
      "Retrieved",
      "Method",
      "Score",
      "GHI kWh/m²/year",
      "Year CV %",
      "GHI coverage %",
      "Capacity kWp",
      "PR %",
      "Output MWh",
      "Min score",
      "Min MWh",
      "Max CV %",
      "Screen",
      "Land and grid",
    ];
    const data = visible.map(({ s, mwh, reason }) => [
      s.name,
      s.lat,
      s.lon,
      s.start + "–" + s.end,
      s.provenance.provider,
      s.provenance.timestamp,
      s.provenance.version,
      s.score,
      s.summary.ghi,
      s.parts[1].value == null ? null : s.parts[1].value * 100,
      s.provenance.coverage.ghi,
      kw,
      pr,
      mwh,
      min,
      target,
      cv,
      reason,
      "Unverified",
    ]);
    downloadCsv("solar-screening.csv", header, data);
  }
  if (!base)
    return (
      <section className="card">
        <h1>Site screening</h1>
        <p>Analyse a point or sample a region to create your candidate list.</p>
        <a className="primary" href="#map">
          Explore Map →
        </a>
        {live && <Batch period={initial} add={add} />}
      </section>
    );
  return (
    <section className="card screening">
      <small>
        RESOURCE SCREEN　/　{base.start}–{base.end}
      </small>
      <div className="row">
        <h2>
          {passing.length} of {rows.length} meet your criteria
        </h2>
        <div className="actions">
          <a href="#map">Add sites</a>
          <button disabled={!visible.length} onClick={download}>
            <Download />
            CSV
          </button>
        </div>
      </div>
      <p>
        Grouped by period, sunny-day definition, score version and weights.{" "}
        {sites.length - group.length} excluded. Select a report to change the
        active group.
      </p>
      {live && <Batch period={base} add={add} />}
      <div className="criteria">
        {(
          [
            ["Capacity · kWp", kw, capacity, 1, 1e9],
            ["PR · %", pr, ratio, 1, 100],
            ["Min score", min, score, 0, 100],
            ["Min MWh/year", target, energy, 0, 1e10],
            ["Max yearly CV · %", cv, variability, 0, 100],
          ] as const
        ).map(([label, v, fn, lo, hi]) => (
          <label key={label}>
            {label}
            <input
              type="number"
              min={lo}
              max={hi}
              step="any"
              value={v}
              onChange={(e) => fn(Math.min(hi, Math.max(lo, +e.target.value)))}
            />
          </label>
        ))}
      </div>
      <div className="row">
        <label>
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => show(e.target.checked)}
          />{" "}
          Only show matches
        </label>
        <div className="actions">
          <select
            aria-label="Rank by"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option>Score</option>
            <option>Energy</option>
            <option>Lowest yearly CV</option>
          </select>
          {live && (
            <button
              disabled={!visible.length || refresh.isPending}
              onClick={() => refresh.mutate()}
            >
              <RefreshCw />
              {refresh.isPending
                ? "Checking…"
                : "Recheck first " + Math.min(5, visible.length)}
            </button>
          )}
        </div>
      </div>
      {refresh.error && <p role="alert">{refresh.error.message}</p>}
      {refresh.isSuccess && (
        <p role="status">
          Reports rechecked. Provider records may be cached for 24 hours.
        </p>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Candidate",
                "Score",
                "Annual GHI",
                "Year CV",
                "MWh/year",
                "GHI coverage",
                "Result",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map(({ s, mwh, reason, pass }) => (
              <tr key={id(s)}>
                <td>
                  <button onClick={() => select(s)}>{s.name}</button>
                  <br />
                  {fmt(s.lat, 4)}, {fmt(s.lon, 4)}
                </td>
                <td>{fmt(s.score)}</td>
                <td>{fmt(s.summary.ghi)}</td>
                <td>
                  {s.parts[1].value == null
                    ? "—"
                    : fmt(s.parts[1].value * 100) + "%"}
                </td>
                <td>{fmt(mwh)}</td>
                <td>{fmt(s.provenance.coverage.ghi, 4)}%</td>
                <td className={pass ? "pass" : ""}>{reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && (
        <p>No matching candidates. Review the thresholds or add sites.</p>
      )}
      <p>
        Annual GHI in kWh/m². Lower yearly CV indicates more consistent
        irradiation. PR applies to this screen only. Results exclude land
        rights, flood exposure, grid access and permitting.
      </p>
    </section>
  );
}
export function Footer({
  live,
  count,
  repo,
}: {
  live: boolean;
  count: number;
  repo: string;
}) {
  return (
    <footer className="sitefoot">
      <div className="footgrid">
        <div>
          <h3>
            <Sun /> SolarSite Intelligence
          </h3>
          <p>
            Solar resource screening for project teams. Confirm site conditions
            independently before development.
          </p>
          <b>Live workspace · {count} saved</b>
        </div>
        <div>
          <b>Workspace</b>
          <a href="#map">Site explorer</a>
          <a href="#screen">Screen candidates</a>
          <a href="#compare">Comparison</a>
          <a href="#calculator">Generation model</a>
          <a href="#finance">Project economics</a>
          <a href="#saved">Saved reports</a>
        </div>
        <div>
          <b>Data & evidence</b>
          <a href="#method">Methodology</a>
          <a href="https://power.larc.nasa.gov/docs/">NASA POWER</a>
          <a href="https://open-meteo.com/">Open-Meteo · ERA5</a>
          <a href="https://open-meteo.com/en/docs/elevation-api">
            Copernicus DEM
          </a>
          <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
        </div>
        <div>
          <b>Project</b>
          <a href="#about">About Saniya Khan</a>
          <a href={repo}>GitHub ↗</a>
          <a href="mailto:saniyakhan.tech01@gmail.com">Contact</a>
          {live && <Status />}
        </div>
      </div>
      <div className="row">
        <span>© {new Date().getFullYear()} Saniya Khan</span>
        <a href="#home">Return home ↑</a>
      </div>
    </footer>
  );
}
function Status() {
  const q = useHealth();
  return (
    <button onClick={() => q.refetch()} disabled={q.isFetching}>
      <Radio />
      {q.isFetching
        ? "Checking API"
        : q.isError
          ? "API offline · retry"
          : "API online · recheck"}
    </button>
  );
}

export function parseSites(text: string, period: Point): Point[] {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .filter((x) => x.trim());
  if (!lines.length || lines.length > 5)
    throw Error("Enter one to five locations.");
  const cells = new Set<string>();
  return lines.map((line, i) => {
    const parts = line.split(/[,\t]/).map((x) => x.trim());
    const [name, latitude, longitude] = parts,
      lat = Number(latitude),
      lon = Number(longitude);
    if (
      parts.length !== 3 ||
      !name ||
      name.length > 80 ||
      !latitude ||
      !longitude ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    )
      throw Error("Check name and decimal coordinates on row " + (i + 1) + ".");
    const key = lat + "," + lon;
    if (cells.has(key))
      throw Error("Duplicate coordinates on row " + (i + 1) + ".");
    cells.add(key);
    return { name, lat, lon, start: period.start, end: period.end };
  });
}
function Batch({
  period,
  add,
}: {
  period: Point;
  add: (sites: Site[]) => void;
}) {
  const [text, edit] = useState("");
  const batch = useMutation({
    mutationFn: async () =>
      request<Site[]>("analysis/compare", { sites: parseSites(text, period) }),
    onSuccess: add,
  });
  return (
    <details className="batch">
      <summary>Analyse a shortlist · paste up to five sites</summary>
      <p>
        Enter one site per line as name, latitude, longitude. Tab-separated
        spreadsheet rows work too. Coordinates are sent to weather providers.
        Sites within the same grid can share source data.
      </p>
      <textarea
        aria-label="Candidate coordinates"
        rows={4}
        value={text}
        disabled={batch.isPending}
        onChange={(e) => {
          edit(e.target.value);
          batch.reset();
        }}
        placeholder={"Site A, 26.92, 70.91\nSite B, 23.24, 69.67"}
      />
      <button
        className="primary"
        disabled={batch.isPending || !text.trim()}
        onClick={() => batch.mutate()}
      >
        {batch.isPending
          ? "Retrieving histories…"
          : "Analyse shortlist · " + period.start + "–" + period.end}
      </button>
      {batch.error && <p role="alert">{batch.error.message}</p>}
      {batch.isSuccess && (
        <p role="status">{batch.data.length} reports returned.</p>
      )}
    </details>
  );
}
