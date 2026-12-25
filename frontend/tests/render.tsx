import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { monsoon, Report, Calculator, Compare } from "../src/Analytics";
import { generation, category } from "../src/domain";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
const sites = JSON.parse(fs.readFileSync("public/demo.json", "utf8"));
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
    <Report site={s} kw={1000} saved={false} live={false} save={noop} />,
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
  const text = render(
    <Compare sites={sites} live={false} select={noop} kw={1000} />,
  );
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
