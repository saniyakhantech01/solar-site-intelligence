import { lazy, Suspense, useState, useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { MapPin, SlidersHorizontal } from "lucide-react";
import {
  request,
  generation,
  fmt,
  id,
  point,
  type Site,
  type Point,
  category,
} from "./domain";
const Map = lazy(() => import("./Map"));
type Result = {
  name: string;
  admin1: string;
  latitude: number;
  longitude: number;
};
export default function Explore({
  sites,
  live,
  select,
  kw,
  capacity,
  initial,
  add,
}: {
  sites: Site[];
  live: boolean;
  select: (s: Site) => void;
  kw: number;
  capacity: (n: number) => void;
  initial: Point;
  add: (s: Site[]) => void;
}) {
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width:760px)").matches,
  );
  useEffect(() => {
    const m = window.matchMedia("(max-width:760px)");
    const sync = () => {
      setMobile(m.matches);
      drawer.current?.close();
    };
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, []);
  const drawer = useRef<HTMLDialogElement>(null);
  const [p, pick] = useState<Point>(initial),
    [q, search] = useState(""),
    [country, setCountry] = useState("IN"),
    [radius, setRadius] = useState(150),
    [min, setMin] = useState(0),
    [open, toggle] = useState(true);
  const results = useMutation({
    mutationFn: () =>
      request<Result[]>(
        "locations/search?q=" + encodeURIComponent(q) + "&country=" + country,
      ),
  });
  const run = useMutation({
    mutationFn: async (region: boolean) =>
      region
        ? request<Site[]>("analysis/region", { ...point(p), radius })
        : [await request<Site>("analysis/location", point(p))],
    onSuccess: (rows, region) => {
      add(rows);
      if (!region) select(rows[0]);
      else {
        pick(rows[0]);
        drawer.current?.close();
      }
    },
  });
  const list = sites
    .filter(
      (s) =>
        (!min || (s.score ?? -1) >= min) &&
        s.start === p.start &&
        s.end === p.end,
    )
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const selected = sites.find((s) => id(s) === id(p));
  const filters = (
    <aside>
      <h3>Location search</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          results.mutate();
        }}
      >
        <input
          aria-label="Search location"
          placeholder="Search city"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {live && (
          <>
            <label>
              Country code
              <input
                maxLength={2}
                value={country}
                onChange={(e) => setCountry(e.target.value.toUpperCase())}
              />
            </label>
            <button disabled={q.length < 2 || results.isPending}>
              {results.isPending ? "Searching…" : "Search"}
            </button>
          </>
        )}
      </form>
      {results.data?.map((r) => (
        <button
          key={r.latitude + "," + r.longitude}
          onClick={() =>
            pick({
              ...point(p),
              name: r.name,
              lat: r.latitude,
              lon: r.longitude,
            })
          }
        >
          {r.name} · {r.admin1}
        </button>
      ))}
      {results.data?.length === 0 && "No matches"}
      {results.error?.message}
      {live && (
        <div className="pair">
          {(["lat", "lon", "start", "end"] as const).map((k) => (
            <label key={k}>
              {k}
              <input
                type="number"
                value={p[k]}
                onChange={(e) =>
                  pick({
                    ...point(p),
                    name:
                      k === "lat" || k === "lon" ? "Selected point" : p.name,
                    [k]: +e.target.value,
                  })
                }
              />
            </label>
          ))}
        </div>
      )}
      <label>
        Capacity · kWp
        <input
          type="number"
          min="1"
          value={kw}
          onChange={(e) => capacity(+e.target.value)}
        />
      </label>
      <label>
        Minimum score · {min}
        <input
          type="range"
          value={min}
          onChange={(e) => setMin(+e.target.value)}
        />
      </label>
      {live && (
        <>
          <label>
            Radius · km
            <input
              type="number"
              value={radius}
              onChange={(e) => setRadius(+e.target.value)}
            />
          </label>
          <button disabled={run.isPending} onClick={() => run.mutate(true)}>
            Sample region
          </button>
        </>
      )}
    </aside>
  );
  return (
    <>
      <div className="row">
        <h1>Explore map</h1>
        <button
          onClick={() =>
            matchMedia("(max-width:760px)").matches
              ? drawer.current?.showModal()
              : toggle(!open)
          }
        >
          <SlidersHorizontal />
          Filters
        </button>
      </div>
      <div className={"workspace " + (!open ? "wide" : "")}>
        {!mobile && open && <div className="desktopFilters">{filters}</div>}
        {mobile && (
          <dialog ref={drawer} aria-label="Location filters" className="drawer">
            <button onClick={() => drawer.current?.close()}>
              Close filters
            </button>
            {filters}
            <button className="primary" onClick={() => drawer.current?.close()}>
              Show map
            </button>
          </dialog>
        )}
        <Suspense fallback={<div className="loading" />}>
          <Map sites={list} p={p} radius={radius} kw={kw} pick={pick} />
        </Suspense>
        <aside>
          <MapPin />
          <h2>{p.name}</h2>
          <p>
            {p.lat}°, {p.lon}°
          </p>
          {selected && (
            <>
              <strong className="big">{fmt(selected.score)}</strong>
              <p>{category(selected.score)} solar resource</p>
              <b>{fmt(selected.summary.daily)} kWh/m²/day</b>
              <p>
                {fmt(generation(kw / 1000, selected.summary.ghi, 0.8))} MWh/year
                · {fmt(kw)} kWp at 80% PR
              </p>
              <p>
                {fmt(selected.provenance.coverage.ghi, 4)}% GHI coverage ·
                elevation {fmt(selected.elevation)} m
              </p>
              <button
                onClick={() => {
                  add([selected]);
                  location.hash = "finance";
                }}
              >
                Estimate costs →
              </button>
            </>
          )}
          <p>
            Click the map or enter coordinates. The dashed ring marks the
            sampling radius.{" "}
          </p>
          <button
            className="primary"
            disabled={run.isPending || kw <= 0}
            onClick={() => run.mutate(false)}
          >
            {run.isPending ? "Retrieving history…" : "Analyse location"}
          </button>
          <p role="alert">{run.error?.message}</p>
          <a href="#compare">Compare locations →</a>
        </aside>
      </div>
      <div className="row">
        <h2>Ranked candidates · {list.length}</h2>
        <a href="#screen">Screen against project targets →</a>
      </div>
      {!list.length && <p>No matches for these filters.</p>}
      {list.map((s, i) => (
        <div className="rank row" key={id(s)}>
          <button onClick={() => pick(s)}>
            {i + 1}　{s.name}
          </button>
          <span>{fmt(s.summary.daily)} kWh/m²/day</span>
          <b>
            {fmt(s.score)} · {category(s.score)}
          </b>
          <button onClick={() => select(s)}>View report</button>
        </div>
      ))}
      <p>
        Geocoding via Open-Meteo / GeoNames. Samples within a source cell may
        share observations.
      </p>
    </>
  );
}
