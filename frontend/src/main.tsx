import { LiveHome, Footer, Screen } from "./Workspace";
import { useState, useEffect, lazy, Suspense } from "react";
const Finance = lazy(() => import("./Finance"));
import { get, put, readSaved } from "./Storage";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Sun, Moon, Bookmark, Menu, X } from "lucide-react";
import { fmt, id, request, type Site, type Point } from "./domain";
const Calculator = lazy(() =>
  import("./Analytics").then((m) => ({ default: m.Calculator })),
);
const Report = lazy(() =>
  import("./Analytics").then((m) => ({ default: m.Report })),
);
const Compare = lazy(() =>
  import("./Analytics").then((m) => ({ default: m.Compare })),
);

import "@fontsource-variable/inter";
import "./style.css";
const Explore = lazy(() => import("./Explore"));
const repo =
  import.meta.env.VITE_REPO_URL ||
  "https://github.com/saniyakhantech01/solar-site-intelligence";
const links = {
  home: "Home",
  map: "Explore Map",
  screen: "Screen",
  compare: "Compare",
  calculator: "Energy",
  finance: "Economics",
  method: "Methodology",
  about: "About",
};
function Saved({
  sites,
  select,
  remove,
}: {
  sites: Site[];
  select: (s: Site) => void;
  remove: (s: Site) => void;
}) {
  const [grid, set] = useState(true),
    [q, filter] = useState(""),
    [sort, order] = useState(false);
  return (
    <>
      <h1>Saved reports</h1>
      <div className="actions">
        <input
          placeholder="Filter sites"
          aria-label="Filter sites"
          value={q}
          onChange={(e) => filter(e.target.value)}
        />
        <button onClick={() => set(!grid)}>{grid ? "List" : "Grid"}</button>
        <button onClick={() => order(!sort)}>
          Sort by {sort ? "name" : "score"}
        </button>
      </div>
      {!sites.length && <p>Open a report to save it in this browser.</p>}
      <div className={grid ? "steps" : ""}>
        {sites
          .filter((s) => s.name.toLowerCase().includes(q.toLowerCase()))
          .sort((a, b) =>
            sort
              ? (b.score ?? -1) - (a.score ?? -1)
              : a.name.localeCompare(b.name),
          )
          .map((s) => (
            <section className="card" key={id(s)}>
              <h2>{s.name}</h2>
              <p>
                {s.start}–{s.end} · {fmt(s.score)} / 100
              </p>
              <button onClick={() => select(s)}>Open</button>{" "}
              <button onClick={() => remove(s)}>Remove</button>
            </section>
          ))}
      </div>
    </>
  );
}
function Info({ about, live }: { about: boolean; live: boolean }) {
  const { data: method, error } = useQuery({
    queryKey: ["method"],
    enabled: live && !about,
    queryFn: () =>
      request<{
        version: string;
        factors: string[];
        weights: number[];
        scales: number[][];
        sunnyHours: number;
      }>("methodology"),
  });
  return (
    <section className="card info">
      {about ? (
        <>
          <h1>About SolarSite</h1>
          <p>
            SolarSite Intelligence is a preliminary screening tool by Saniya
            Khan. Use it to investigate weather patterns before commissioning a
            site survey.
          </p>
          <a href="https://www.linkedin.com/in/saniya-khan01/">LinkedIn ↗</a> ·{" "}
          <a href="mailto:saniyakhan.tech01@gmail.com">Email Saniya</a>
        </>
      ) : (
        <>
          <h1>Methodology</h1>
          <h2>Resource score · {method?.version ?? "default v1.0"}</h2>
          <p>
            Linear scales, clipped at 0 and 100. Default heuristic weights are
            project choices. Missing required inputs prevent a total.
          </p>
          {error && (
            <p role="alert">
              Active methodology unavailable. Showing default settings.
            </p>
          )}
          {method?.weights ? (
            <>
              <p>Sunny day threshold · {method.sunnyHours} h</p>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Metric</th>
                      <th>Weight</th>
                      <th>Zero points</th>
                      <th>Full points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {method.factors.map((f, i) => (
                      <tr key={f}>
                        <td>
                          {f} ·{" "}
                          {["kWh/m²/year", "fraction", "fraction", "°C"][i]}
                        </td>
                        <td>{fmt(100 * method.weights[i])}%</td>
                        <td>{method.scales[i][0]}</td>
                        <td>{method.scales[i][1]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            [
              "60% · Annual horizontal irradiation from 1,200 to 2,300 kWh/m²",
              "20% · Annual variation from 12% to 0% (two years minimum)",
              "10% · Variation across monthly daily averages from 45% to 0%",
              "10% · Mean air temperature from 40 to 20 °C, a coarse operating proxy",
            ].map((t) => <p key={t}>{t}</p>)
          )}
          <p>
            Variation = population standard deviation divided by mean. Score
            bands start at 0 low, 40 limited, 55 moderate, 70 strong and 85 very
            strong. The resource score excludes land suitability.
          </p>
          <h2>Energy and evidence</h2>
          <p>
            Annual kWh ≈ kWp × annual GHI divided by 1 kW/m² × 0.80. Losses are
            included once. This approximation omits shading, array geometry and
            clipping. Sunshine hours measure duration, not energy.
          </p>
          <p>
            Live mode uses daily UTC POWER solar data and ERA5 weather. A
            missing day invalidates that metric’s affected totals. We group
            radius samples into approximate 1° cells. Nearby points may share
            underlying observations.
          </p>
        </>
      )}
    </section>
  );
}
function App() {
  const live = true;
  const [page, go] = useState(location.hash.slice(1) || "home"),
    [menu, toggle] = useState(false),
    [dark, theme] = useState(get("theme") === "dark"),
    [kw, capacity] = useState(1000),
    [reports, set] = useState<Site[]>([]),
    [active, focus] = useState<Site>();
  const [saved, store] = useState<Site[]>(readSaved),
    [persistent, persist] = useState(true);
  useEffect(() => {
    const route = () => {
      go(location.hash.slice(1) || "home");
      toggle(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    put("theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    persist(put("sites", JSON.stringify(saved)));
  }, [saved]);
  const visible = saved.filter(
    (s) => !s.provenance.provider.startsWith("Synthetic"),
  );
  const sites = [
    ...reports,
    ...visible.filter((v) => !reports.some((r) => id(r) === id(v))),
  ];
  const s = active ?? sites[0];
  const last = new Date().getFullYear() - 1;
  const start: Point = s ?? {
    lat: 26.9157,
    lon: 70.9083,
    name: "Jaisalmer",
    start: last - 9,
    end: last,
  };
  const add = (rows: Site[]) => {
    focus(rows[0]);
    set((prev) => [
      ...rows,
      ...prev.filter((a) => !rows.some((b) => id(a) === id(b))),
    ]);
  };
  function select(site: Site) {
    if (live && !site.provenance.provider.startsWith("Synthetic")) add([site]);
    focus(site);
    location.hash = "report";
  }
  const isSaved = (x: Site) => visible.some((a) => id(a) === id(x));
  const save = (x: Site) =>
    store(
      isSaved(x)
        ? saved.filter((a) => !visible.includes(a) || id(a) !== id(x))
        : [x, ...saved],
    );
  return (
    <>
      <header>
        <div className="bar">
          <a className="brand" href="#home">
            <Sun />
            SolarSite<span>Intelligence</span>
          </a>
          <nav className={menu ? "show" : ""}>
            {Object.entries(links).map(([k, v]) => (
              <a
                key={k}
                href={"#" + k}
                aria-current={page === k ? "page" : undefined}
                onClick={() => toggle(false)}
              >
                {v}
              </a>
            ))}
            <a href={repo}>GitHub ↗</a>
          </nav>
          <div className="actions">
            <a aria-label="Saved sites" href="#saved">
              <Bookmark />
            </a>
            <button aria-label="Switch theme" onClick={() => theme(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="mobile"
              aria-label="Menu"
              aria-expanded={menu}
              onClick={() => toggle(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        {!persistent && (
          <p role="alert">
            Browser storage unavailable. Changes last only for this session.
          </p>
        )}
        {["report", "calculator", "screen", "finance"].includes(page) &&
          sites.length > 0 && (
            <select
              className="site"
              aria-label="Location"
              value={id(s)}
              onChange={(e) =>
                focus(sites.find((a) => id(a) === e.target.value))
              }
            >
              {sites.map((a) => (
                <option key={id(a)} value={id(a)}>
                  {a.name} · {a.start}–{a.end}
                </option>
              ))}
            </select>
          )}
        <Suspense fallback={<div className="loading" />}>
          {page === "screen" ? (
            <Screen
              initial={start}
              {...{ sites, kw, select, capacity, add, live }}
            />
          ) : page === "home" && live ? (
            <LiveHome
              initial={start}
              {...{ sites, kw, select, capacity, add }}
            />
          ) : page === "finance" ? (
            <Finance key={id(start)} site={s} kw={kw} capacity={capacity} />
          ) : page === "map" ? (
            <Explore
              key={String(live)}
              initial={start}
              {...{ live, sites, kw, capacity, select, add }}
            />
          ) : page === "report" && s ? (
            <Report
              key={id(s) + live + kw}
              site={s}
              {...{ live, kw }}
              saved={isSaved(s)}
              save={() => save(s)}
            />
          ) : page === "compare" ? (
            <Compare
              key={id(start) + live + kw.toString()}
              sites={sites
                .filter(
                  (a) =>
                    a.start === start.start &&
                    a.end === start.end &&
                    a.provenance.version === s.provenance.version &&
                    a.provenance.threshold === s.provenance.threshold &&
                    a.parts.every((p, i) => p.weight === s.parts[i].weight),
                )
                .sort(
                  (a, b) =>
                    Number(id(b) === id(start)) - Number(id(a) === id(start)),
                )}
              {...{ kw, live, select }}
            />
          ) : page === "calculator" ? (
            <Calculator key={id(start) + live} {...{ s, kw, capacity, live }} />
          ) : page === "saved" ? (
            <Saved sites={visible} select={select} remove={save} />
          ) : page === "about" || page === "method" ? (
            <Info live={live} about={page === "about"} />
          ) : (
            <a href="#map">Select a location →</a>
          )}
        </Suspense>
      </main>
      <Footer live={live} count={visible.length} repo={repo} />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider
    client={
      new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 300000 } },
      })
    }
  >
    <App />
  </QueryClientProvider>,
);
