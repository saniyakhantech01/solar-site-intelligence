import { useEffect, useRef, useState } from "react";
import { Maximize } from "lucide-react";
import { type Site, type Point, fmt } from "./domain";
const layers: Record<
  string,
  {
    read: (s: Site) => number | null;
    unit: string;
    cut: number;
    lower?: boolean;
  }
> = {
  Score: { read: (s) => s.score, unit: "points", cut: 70 },
  "Daily GHI": { read: (s) => s.summary.daily, unit: "kWh/m²/day", cut: 5 },
  "Annual GHI": { read: (s) => s.summary.ghi, unit: "kWh/m²/year", cut: 1800 },
  Sunshine: { read: (s) => s.summary.sun, unit: "h/year", cut: 2000 },
  "Annual variation": {
    read: (s) => (s.parts[1].value == null ? null : s.parts[1].value * 100),
    unit: "% CV",
    cut: 5,
    lower: true,
  },
  "Cloud cover": {
    read: (s) => s.summary.cloud,
    unit: "%",
    cut: 40,
    lower: true,
  },
  Coverage: { read: (s) => s.provenance.coverage.ghi, unit: "% GHI", cut: 100 },
};
type Layer = {
  addTo: (map: MapView) => Layer;
  on: (event: string, fn: () => void) => Layer;
  bindTooltip: (text: HTMLElement) => Layer;
};
type Pair = [number, number];
type MapView = {
  fitBounds: (coords: Pair[], options: object) => void;
  getZoom: () => number;
  setView: (xy: Pair, z: number) => MapView;
  on: (
    e: string,
    fn: (e: { latlng: { lat: number; lng: number } }) => void,
  ) => void;
  remove: () => void;
  invalidateSize: () => void;
  removeLayer: (l: Layer) => void;
};
type Leaf = {
  map: (el: HTMLElement) => MapView;
  tileLayer: (url: string, opt: object) => Layer;
  circle: (xy: Pair, opt: object) => Layer;
  circleMarker: (xy: Pair, opt: object) => Layer;
};
declare global {
  interface Window {
    L?: Leaf;
  }
}
let loading: Promise<Leaf>;
function leaflet() {
  return (loading ??= new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.append(css);
    const script = document.createElement("script");
    script.crossOrigin = "anonymous";
    script.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.onload = () => resolve(window.L!);
    script.onerror = reject;
    document.head.append(script);
  }));
}
export default function Map({
  sites,
  p,
  pick,
  radius,
  kw,
}: {
  sites: Site[];
  p: Point;
  pick: (s: Point) => void;
  radius: number;
  kw: number;
}) {
  const el = useRef<HTMLDivElement>(null),
    fn = useRef(pick),
    current = useRef(p);
  fn.current = pick;
  current.current = p;
  const [map, set] = useState<MapView>(),
    [layer, change] = useState("Score"),
    [error, fail] = useState(false);
  useEffect(() => {
    let view: MapView | undefined,
      active = true,
      cleanup: () => void = () => {};
    const timer = setTimeout(() => fail(true), 6000);
    leaflet()
      .then((L) => {
        if (!active) return;
        view = L.map(el.current!).setView([23, 76], 5);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 18,
        }).addTo(view);
        const observer = new ResizeObserver(() => view?.invalidateSize());
        observer.observe(el.current!);
        cleanup = () => observer.disconnect();
        view.on("click", ({ latlng }) => {
          fn.current({
            ...current.current,
            name: "Selected point",
            lat: +latlng.lat.toFixed(5),
            lon: +(((((latlng.lng + 180) % 360) + 360) % 360) - 180).toFixed(5),
          });
        });
        set(view);
      })
      .catch(() => fail(true));
    return () => {
      cleanup();
      clearTimeout(timer);
      active = false;
      view?.remove();
    };
  }, []);
  useEffect(() => {
    if (!map) return;
    if (
      radius > 0 &&
      radius <= 500 &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lon) <= 180
    ) {
      const ring = window
        .L!.circle([p.lat, p.lon], {
          radius: radius * 1000,
          interactive: false,
          fillOpacity: 0.05,
          color: "#17654c",
          weight: 2,
          dashArray: "6 5",
        })
        .addTo(map);
      return () => map.removeLayer(ring);
    }
  }, [map, p.lat, p.lon, radius]);
  useEffect(() => {
    if (!map) return;
    const all: Point[] =
      Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? [...sites, p] : sites;
    const markers = all.map((s, i) => {
      const metric = layers[layer];
      const value = i === sites.length ? null : metric.read(sites[i]);
      const text = document.createElement("span");
      text.textContent =
        s.name +
        (i === sites.length
          ? " · Selected"
          : " · " + fmt(value) + " " + metric.unit);
      if (i < sites.length) {
        const site = sites[i];
        text.textContent +=
          " · " +
          s.lat.toFixed(4) +
          ", " +
          s.lon.toFixed(4) +
          " · " +
          fmt(
            site.summary.ghi == null || kw <= 0
              ? null
              : (site.summary.ghi * kw * 0.8) / 1000,
          ) +
          " MWh/y at PR 0.80";
      }
      return window
        .L!.circleMarker([s.lat, s.lon], {
          radius: i === sites.length ? 16 : 10,
          weight: 3,
          color: i === sites.length ? "#173f35" : "white",
          fillOpacity: i === sites.length ? 0 : 1,
          fillColor:
            value == null
              ? "gray"
              : (metric.lower ? value <= metric.cut : value >= metric.cut)
                ? "#11845d"
                : "#f4b942",
          interactive: i !== sites.length,
        })
        .addTo(map)
        .bindTooltip(text)
        .on("click", () => fn.current(s));
    });
    return () => markers.forEach((m) => map.removeLayer(m));
  }, [map, sites, p, layer, kw]);
  useEffect(() => {
    if (map && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
      map.setView([p.lat, p.lon], map.getZoom());
  }, [map, p.lat, p.lon]);
  const extent = (field: "lat" | "lon") => {
    const vals = sites.map((s) => s[field]);
    const min = Math.min(...vals),
      max = Math.max(...vals);
    return (v: number) =>
      max === min ? 50 : 15 + (65 * (v - min)) / (max - min);
  };
  return (
    <section className="map">
      <div ref={el} className="tiles" />
      {!map && (
        <div className="offline">
          <small>
            {error ? "Basemap offline" : "Loading basemap…"} · Coordinate plot ↑
            N
          </small>
          {sites.map((s, i) => (
            <button
              key={i}
              style={{
                position: "absolute",
                left: extent("lon")(s.lon) + "%",
                top: 90 - extent("lat")(s.lat) + "%",
                transform: "translate(-50%,-50%)",
                border:
                  s.lat === p.lat && s.lon === p.lon ? "2px solid #173f35" : "",
              }}
              onClick={() => pick(s)}
            >
              {s.name} · {fmt(layers[layer].read(s))}
            </button>
          ))}
        </div>
      )}
      <div className="legend">
        <select
          aria-label="Layer"
          value={layer}
          onChange={(e) => change(e.target.value)}
        >
          {Object.keys(layers).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>{" "}
        Green {layers[layer].lower ? "≤" : "≥"} {layers[layer].cut}{" "}
        {layers[layer].unit} · Amber outside · Gray missing · Display thresholds
        only ·{" "}
        {["Cloud cover", "Sunshine"].includes(layer)
          ? "ERA5 0.25°"
          : "Solar grid 1°"}
      </div>
      {map && (
        <div className="mapactions">
          <button
            disabled={!sites.length}
            onClick={() =>
              map.fitBounds(
                sites.map((s) => [s.lat, s.lon]),
                { padding: [40, 60], maxZoom: 12 },
              )
            }
          >
            Fit sites
          </button>
          <button
            disabled={Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180}
            onClick={() => map.setView([p.lat, p.lon], 13)}
          >
            Zoom to point
          </button>
        </div>
      )}
      {document.fullscreenEnabled && (
        <button
          className="expand"
          aria-label="Fullscreen"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : el.current?.parentElement?.requestFullscreen()
          }
        >
          <Maximize />
        </button>
      )}
    </section>
  );
}
