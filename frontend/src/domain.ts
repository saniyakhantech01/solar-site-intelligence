// All browser requests use public URLs. An explicit Render base overrides same-origin routing.
const configured = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "");
export const api = configured
  ? configured.endsWith("/api/v1")
    ? configured
    : configured + "/api/v1"
  : "/api/v1";
export async function request<T>(path: string, data?: unknown): Promise<T> {
  const res = await fetch(path.startsWith("/") ? path : api + "/" + path, {
    signal: AbortSignal.timeout(100000),
    ...(data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  if (!res.ok)
    throw Error(
      res.status === 422
        ? "Check coordinates and select up to ten complete years."
        : res.status === 429
          ? "Busy. Try again in one minute."
          : "Data unavailable. Check connection and try again.",
    );
  if (!res.headers.get("content-type")?.includes("json"))
    throw Error(
      "Expected a JSON response. Check the API base URL and deployment routing.",
    );
  return res.json();
}
export const labels = {
  daily: "Daily GHI · kWh/m²/day",
  ghi: "Irradiation · kWh/m²",
  sun: "Sunshine · h",
  sunny: "Sunny days",
  temp: "Temperature · °C",
  rain: "Rainfall · mm",
  cloud: "Cloud cover · %",
  wind: "Wind · m/s",
};
export type Key = keyof typeof labels;
export type Metrics = Record<Key, number | null>;
export type Row = Metrics & { period: string };
export type Point = {
  name: string;
  lat: number;
  lon: number;
  start: number;
  end: number;
};
export type Site = Point & {
  exposure?: {
    days: number;
    lowDays: number | null;
    longestLowRun: number | null;
    wetDays: number | null;
    hotDays: number | null;
    overcastDays: number | null;
  };
  state?: string;
  score: number | null;
  elevation: number | null;
  summary: Metrics;
  years: Row[];
  months: Row[];
  typical: Row[];
  parts: {
    label: string;
    value: number | null;
    weight: number;
    normalized: number | null;
    points: number | null;
  }[];
  feasibility: Record<string, string>;
  provenance: {
    provider: string;
    resolution: string;
    timestamp: string;
    coverage: Record<string, number>;
    threshold: number;
    version: string;
  };
};
export const keys = Object.keys(labels) as Key[];
export const id = (s: Point) => [s.lat, s.lon, s.start, s.end].join("/");
export const point = ({ lat, lon, start, end, name }: Point) => ({
  lat,
  lon,
  start,
  end,
  name,
});
export const fmt = (v?: number | null, d = 2) =>
  v == null || !Number.isFinite(v)
    ? "Unavailable"
    : v.toLocaleString("en-IN", { maximumFractionDigits: d });
export const category = (s: number | null) =>
  s === null
    ? "Incomplete"
    : s >= 85
      ? "Very strong"
      : s >= 70
        ? "Strong"
        : s >= 55
          ? "Moderate"
          : s >= 40
            ? "Limited"
            : "Low";
export function downloadCsv(
  filename: string,
  header: string[],
  data: (string | number | null)[][],
) {
  const csv = [header, ...data]
    .map((r) =>
      r
        .map((v) => {
          const text = String(v ?? "");
          return (
            '"' +
            (typeof v === "string" && /^\s*[=+@-]/.test(text) ? "'" : "") +
            text.replaceAll('"', '""') +
            '"'
          );
        })
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv" }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function csv(rows: Row[], site: Site, view: string) {
  const p = site.provenance;
  downloadCsv(
    "solarsite-history.csv",
    [
      "Location",
      "Latitude",
      "Longitude",
      "Provider",
      "Report timestamp",
      "Start year",
      "End year",
      "View",
      "Period",
      ...Object.values(labels),
    ],
    rows.map((r) => [
      site.name,
      site.lat,
      site.lon,
      p.provider,
      p.timestamp,
      site.start,
      site.end,
      view,
      r.period,
      ...keys.map((k) => r[k]),
    ]),
  );
}
export const generation = (kw: number, h: number | null, pr: number) =>
  h == null || kw <= 0 || pr <= 0 || pr > 1 ? null : kw * h * pr;
