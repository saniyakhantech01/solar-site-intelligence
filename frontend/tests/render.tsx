import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { monsoon, Report, Calculator, Compare } from "../src/Analytics";
import { generation, category } from "../src/domain";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
const sites = JSON.parse(fs.readFileSync("tests/fixture.json", "utf8"));
const s = sites[0];
const noop = () => {};
const render = (element: React.ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      {element}
    </QueryClientProvider>,
  );
test("report renders synthetic evidence and limitations", () => {
  const text = render(
    <Report site={s} kw={1000} saved={false} live save={noop} />,
  );
  for (const word of [
    "Jaisalmer",
    "Synthetic demo",
    "Unverified",
    String(s.score),
    "Score evidence",
    "Data quality",
    "Local AI disconnected",
  ])
    assert.ok(text.includes(word), word);
});
test("comparison shows all initial candidates", () => {
  const text = render(<Compare sites={sites} live select={noop} kw={1000} />);
  for (const site of sites.slice(0, 3)) assert.ok(text.includes(site.name));
});
test("ratio is applied once", () => {
  assert.equal(generation(5000, 1800, 0.8), 7200000);
  assert.equal(generation(5000, null, 0.8), null);
  assert.ok(
    render(
      <Calculator
        s={{ ...s, summary: { ...s.summary, ghi: 1800 } }}
        kw={5000}
        capacity={noop}
      />,
    ).includes("72,00,000"),
  );
});
test("category boundaries", () =>
  assert.deepEqual([null, 39, 40, 55, 70, 85].map(category), [
    "Incomplete",
    "Low",
    "Limited",
    "Moderate",
    "Strong",
    "Very strong",
  ]));

test("seasonal comparison uses monthly averages", () => {
  const site = {
    ...s,
    summary: { ghi: 1000 },
    typical: Array.from({ length: 12 }, (_, i) => ({
      ghi: i >= 5 && i < 9 ? 50 : 100,
    })),
  };
  assert.match(monsoon(site, 1000), /50% lower/);
  site.typical[2].ghi = null;
  assert.match(monsoon(site, 1000), /unavailable/);
});
import { evaluate, Screen, LiveHome } from "../src/Workspace";
test("thresholds change eligibility without modifying a score", () => {
  const sample = { ...s, score: 78 };
  assert.equal(evaluate(sample, 1000, 80, 70, 0, 100).pass, true);
  assert.equal(evaluate(sample, 1000, 80, 80, 0, 100).reason, "Score");
  assert.equal(evaluate(sample, 1000, 80, 70, 99999, 100).pass, false);
  assert.equal(
    evaluate({ ...sample, score: null }, 1000, 80, 0, 0, 100).pass,
    false,
  );
  assert.equal(sample.score, 78);
});
test("live workspace does not require a demo dataset", () => {
  const html = render(
    <LiveHome
      initial={s}
      sites={[]}
      capacity={noop}
      kw={500}
      add={noop}
      select={noop}
    />,
  );
  assert.ok(
    html.includes("Find city or district") &&
      html.includes("Requesting forecast"),
  );
  assert.ok(!html.includes("Synthetic demo · seed"));
});
test("screen separates periods", () => {
  const html = render(
    <Screen
      live
      initial={s}
      sites={[s, { ...sites[1], start: 2020 }]}
      capacity={noop}
      kw={500}
      add={noop}
      select={noop}
    />,
  );
  assert.ok(html.includes("1 excluded") && !html.includes("Bhuj"));
});
import { parseSites } from "../src/Workspace";
test("batch coordinates inherit one period and reject duplicates or invalid rows", () => {
  const rows = parseSites("One, 24, 71\nTwo\t20\t72", s);
  assert.equal(rows[1].end, s.end);
  assert.equal(rows[0].lat, 24);
  for (const text of [
    "A,1,2\nB,1,2",
    "A,,5",
    "A,95,30",
    "A,1,abc",
    "A,1,2\n".repeat(6),
  ])
    assert.throws(() => parseSites(text, s));
});
import { cashflow, residentialAid } from "../src/Finance";
test("household incentive tier limits stay independent of project returns", () => {
  assert.equal(residentialAid(1, false), 30000);
  assert.equal(residentialAid(2.5, false), 69000);
  assert.equal(residentialAid(4, false), 78000);
  assert.equal(residentialAid(3, true), 85800);
});
test("cost and revenue account for aid, degradation, escalations and replacement once", () => {
  const m = cashflow(100, 1000, 200, 10, 5, 10, 10, 0, 2, 50, 2);
  assert.equal(m.rows[0].net, 490);
  assert.equal(m.rows[1].net, 389);
  assert.equal(m.payback, 2);
  assert.equal(m.npv, 79);
  assert.equal(m.costPerUnit, 871 / 190);
});
test("discounting and unrecovered capital", () => {
  const m = cashflow(1000, 10000, 0, 100, 1, 0, 0, 10, 1, 0, 0);
  assert.equal(m.payback, undefined);
  assert.ok(Math.abs(m.npv - (-10000 + 900 / 1.1)) < 1e-8);
});
import { Weather } from "../src/Weather";
test("forecast converts MJ to kWh and withholds incomplete period totals", () => {
  const renderWeather = (missing: boolean) => {
    const client = new QueryClient();
    const time = Array.from({ length: 7 }, (_, i) => "2026-01-0" + (i + 1));
    const values = time.map(() => 18);
    client.setQueryData(["outlook", s.lat, s.lon], {
      timezone: "UTC",
      current: { time: time[0] + "T10:00" },
      daily: {
        time,
        shortwave_radiation_sum: missing ? [null, ...values.slice(1)] : values,
        temperature_2m_max: values,
      },
    });
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <Weather site={s} kw={1000} />
      </QueryClientProvider>,
    );
  };
  assert.ok(renderWeather(false).includes("28,000"));
  assert.ok(renderWeather(true).includes("Full-period estimate unavailable"));
});
