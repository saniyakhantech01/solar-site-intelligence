import { useEffect, useRef, useState } from "react";
import { Maximize } from "lucide-react";
import { type Site, type Point, fmt } from "./domain";
type Layer = {
  addTo: (map: MapView) => Layer;
  on: (event: string, fn: () => void) => Layer;
  bindTooltip: (text: HTMLElement) => Layer;
};
type Pair = [number, number];
type MapView = {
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
  live,
}: {
  sites: Site[];
  p: Point;
  pick: (s: Point) => void;
  live: boolean;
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
          if (live)
            fn.current({
              ...current.current,
              name: "Selected point",
              lat: +latlng.lat.toFixed(5),
              lon: +latlng.lng.toFixed(5),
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
  }, [live]);
  useEffect(() => {
    if (!map) return;
    const all: Point[] =
      Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? [...sites, p] : sites;
    const markers = all.map((s, i) => {
      const value =
        i === sites.length
          ? null
          : layer === "Score"
            ? sites[i].score
            : sites[i].summary.daily;
      const text = document.createElement("span");
      text.textContent =
        s.name + (i === sites.length ? " · Selected" : " · " + fmt(value));
      return window
        .L!.circleMarker([s.lat, s.lon], {
          radius: i === sites.length ? 16 : 10,
          weight: 3,
          color: i === sites.length ? "#173f35" : "white",
          fillOpacity: i === sites.length ? 0 : 1,
          fillColor:
            value == null
              ? "gray"
              : value >= (layer === "Score" ? 70 : 5)
                ? "#11845d"
                : "#f4b942",
          interactive: i !== sites.length,
        })
        .addTo(map)
        .bindTooltip(text)
        .on("click", () => fn.current(s));
    });
    return () => markers.forEach((m) => map.removeLayer(m));
  }, [map, sites, p, layer]);
  useEffect(() => {
    if (map && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
      map.setView([p.lat, p.lon], 5);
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
              {s.name} · {fmt(layer === "Score" ? s.score : s.summary.daily)}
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
          <option>Score</option>
          <option>Daily GHI</option>
        </select>{" "}
        Green ≥ {layer === "Score" ? "70" : "5 kWh/m²"} · Amber below · Gray
        missing · {live ? "1° solar grid" : "Synthetic points"}
      </div>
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
