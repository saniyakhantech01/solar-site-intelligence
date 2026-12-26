import { useState, useEffect } from "react";
import { id, fmt, downloadCsv, type Site } from "./domain";
import Chart from "./Chart";

const build = [
  "Modules",
  "Inverters",
  "Mounts & foundations",
  "DC and AC cabling",
  "Transformers & grid tie",
  "Land purchase",
  "Surveys & permits",
  "Civil works & drainage",
  "Freight & installation",
  "Meters & monitoring",
  "Taxes & duties",
  "Contingency",
];
const operations = [
  "Land lease",
  "Operations & maintenance",
  "Cleaning & water",
  "Security & staff",
  "Insurance",
  "Metering & connectivity",
  "Grid charges",
  "Repairs & spares",
  "Administration",
  "Other recurring costs",
];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const rupee = (v: number) => "₹" + fmt(v, 0);
export function residentialAid(kw: number, special: boolean) {
  return Math.round(
    (Math.min(kw, 2) * 30000 + Math.max(0, Math.min(kw - 2, 1)) * 18000) *
      (special ? 1.1 : 1),
  );
}
export function cashflow(
  annual: number,
  capex: number,
  grant: number,
  opex: number,
  price: number,
  loss: number,
  escalation: number,
  discount: number,
  years: number,
  replacement: number,
  when: number,
) {
  let balance = grant - capex,
    npv = balance,
    cost = -balance,
    units = 0;
  const rows = Array.from({ length: years }, (_, i) => {
    const year = i + 1,
      kwh = annual * (1 - loss / 100) ** i,
      revenue = kwh * price,
      expense =
        opex * (1 + escalation / 100) ** i + (when === year ? replacement : 0),
      net = revenue - expense;
    const factor = (1 + discount / 100) ** year;
    balance += net;
    npv += net / factor;
    cost += expense / factor;
    units += kwh / factor;
    return { year, kwh, revenue, expense, net, balance };
  });
  return {
    rows,
    npv,
    costPerUnit: units > 0 ? cost / units : null,
    payback: rows.find((r) => r.balance >= 0)?.year,
  };
}
const drafts = new Map<
  string,
  { input: Record<string, string>; kind: string }
>();
export default function Finance({
  site,
  kw,
  capacity,
}: {
  site?: Site;
  kw: number;
  capacity: (v: number) => void;
}) {
  const key = site ? id(site) : "";
  const [input, set] = useState<Record<string, string>>(
    drafts.get(key)?.input ?? {
      pr: "80",
      years: "25",
      share: "0",
    },
  );
  const [kind, choose] = useState(drafts.get(key)?.kind ?? "farm");
  useEffect(() => {
    if (key) drafts.set(key, { input, kind });
  }, [key, input, kind]);
  const n = (k: string) => Number(input[k] || 0);
  const field = (key: string, label: string, max = 1e12, min = 0) => (
    <label key={key}>
      {label}
      <input
        type="number"
        placeholder="Enter amount"
        min={min}
        max={max}
        step="any"
        value={input[key] ?? ""}
        onChange={(e) => set({ ...input, [key]: e.target.value })}
      />
    </label>
  );
  if (!site || site.summary.ghi == null)
    return (
      <section className="card">
        <h1>Project economics</h1>
        <p>
          Open a report with complete historical irradiation to model production
          and costs.
        </p>
        <a className="primary" href="#home">
          Select a site →
        </a>
      </section>
    );
  const annual = (kw * site.summary.ghi * n("pr")) / 100,
    base = kw * n("rate"),
    capex = base + sum(build.map(n)),
    opex = sum(operations.map(n)),
    grant = n("grant");
  const price =
    (n("share") * n("retail") + (100 - n("share")) * n("sell")) / 100;
  const valid =
    kw > 0 &&
    kw <= 1e9 &&
    Object.values(input).every(
      (v) => Number.isFinite(+v) && +v >= 0 && +v <= 1e12,
    ) &&
    n("pr") > 0 &&
    n("pr") <= 100 &&
    n("share") <= 100 &&
    n("years") >= 1 &&
    n("years") <= 40 &&
    Number.isInteger(n("years")) &&
    ["loss", "esc", "disc"].every((k) => n(k) <= 100) &&
    grant <= capex &&
    (!n("replace") ||
      (Number.isInteger(n("when")) &&
        n("when") >= 1 &&
        n("when") <= n("years")));
  const priced =
    (n("share") === 100 || !!input.sell) &&
    (n("share") === 0 || !!input.retail);
  const complete =
    valid && priced && capex > 0 && operations.some((k) => !!input[k]);
  const model = complete
    ? cashflow(
        annual,
        capex,
        grant,
        opex,
        price,
        n("loss"),
        n("esc"),
        n("disc"),
        n("years"),
        n("replace"),
        n("when"),
      )
    : null;
  const potential = kind === "normal" || kind === "special";
  return (
    <>
      <div className="row">
        <h1>Project economics</h1>
        <button onClick={() => window.print()}>
          Print assumptions & results
        </button>
      </div>
      <p>
        {site.name} · {site.start}–{site.end} · {fmt(site.summary.ghi)} kWh/m²
        per year · {site.provenance.provider}. INR scenario for this site. Cost
        assumptions stay in this tab per location and period until reload. Plant
        capacity is shared across sites.
      </p>
      <div className="metrics">
        {[
          ["Annual energy", valid ? fmt(annual, 0) + " kWh" : "—"],
          ["Plant cost", capex > 0 ? rupee(capex) : "Add costs"],
          [
            "Annual operating cost",
            operations.some((k) => input[k]) ? rupee(opex) : "Add costs",
          ],
          [
            "Year 1 value",
            valid && priced ? rupee(annual * price) : "Set tariff",
          ],
          ["Year 1 net", model ? rupee(model.rows[0].net) : "Incomplete"],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="pair">
        <section className="card">
          <h2>Plant & electricity value</h2>
          <div className="inputs">
            <label>
              Capacity · kWp
              <input
                type="number"
                min={0}
                value={kw}
                onChange={(e) => capacity(+e.target.value)}
              />
            </label>
            {field("pr", "Performance ratio %", 100)}
            {field("share", "Used on site %", 100)}
            {field("sell", "Export tariff ₹/kWh")}
            {field("retail", "Avoided purchase ₹/kWh")}
            {field("rate", "Base installed ₹/kWp")}
          </div>
          <p>
            Use a supplier’s installed price or build a cost from individual
            items. Only add items excluded from the base price.
          </p>
          <details>
            <summary>Historical Indian utility project reference</summary>
            {kind === "farm" && valid && (
              <p>
                Scaled to {fmt(kw)} kWp · {rupee(64200 * kw)} construction
                estimate · {rupee(annual * 2.64)} gross per year if all power
                sells at the reference rate. Excludes operating costs.
              </p>
            )}
            <p>
              <a href="https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2009587&lang=2&reg=48">
                SJVN Raghanesda, Gujarat · 2024 ↗
              </a>{" "}
              reported ₹642 crore for 100 MW and ₹2.64/kWh. Linear scaling gives
              ₹64,200/kW. Published MW and DC kWp may differ. This is a
              historical comparison only, unsuitable as a rooftop quote or
              current bid.
            </p>
            {kind === "farm" && (
              <button
                onClick={() => set({ ...input, rate: "64200", sell: "2.64" })}
              >
                Use reference price and tariff
              </button>
            )}
          </details>
        </section>
        <section className="card">
          <h2>India · government assistance</h2>
          <label>
            Confirm project type · changing resets base price, tariff and grant
            <select
              value={kind}
              onChange={(e) => {
                choose(e.target.value);
                set({ ...input, grant: "", rate: "", sell: "" });
              }}
            >
              <option value="farm">Utility / commercial / unspecified</option>
              <option value="kusum">India · PM-KUSUM Component A</option>
              <option value="normal">India · household rooftop</option>
              <option value="special">
                India · special-category household rooftop
              </option>
            </select>
          </label>
          {potential ? (
            <>
              <p className="alertnote">
                <a href="https://www.pib.gov.in/PressReleaseIframePage.aspx?Lang=1&PRID=2351419&Reg=3">
                  MNRE notice · 18 December 2026 ↗
                </a>{" "}
                New direct applications were paused. Check the official portal
                for reopened slots. State utility allocations follow a separate
                process.
              </p>
              <strong className="big">
                {kw > 0 ? rupee(residentialAid(kw, kind === "special")) : "—"}
              </strong>
              <p>
                Potential PM Surya Ghar central assistance for an eligible
                household. First 2 kWp at{" "}
                {kind === "special" ? "₹33,000" : "₹30,000"} per kWp, next 1 at{" "}
                {kind === "special" ? "₹19,800" : "₹18,000"}. No incremental
                assistance beyond 3 kWp.
              </p>
            </>
          ) : kind === "kusum" ? (
            <p>
              The published procurement incentive goes to the DISCOM. No
              automatic developer grant is included. Confirm allocation, tender
              terms and signed PPA with the implementing agency.
            </p>
          ) : (
            <p>
              No automatic subsidy assumed for solar farms or commercial
              projects. State support, tenders and eligibility need independent
              confirmation.
            </p>
          )}
          <a href="https://static.pib.gov.in/WriteReadData/specificdocs/documents/2024/jul/doc2024730360201.pdf">
            Government schedule · July 2024 ↗
          </a>{" "}
          · <a href="https://www.pmsuryaghar.gov.in/">PM Surya Ghar ↗</a> ·{" "}
          <a href="https://pmkusum.mnre.gov.in/">PM-KUSUM ↗</a>
          <p>
            Published reference only. Location, current scheme availability and
            eligibility are unverified. Only include documented upfront
            assistance below.
          </p>
          {field("grant", "Confirmed upfront assistance ₹")}
        </section>
      </div>
      <div className="pair">
        {[build, operations].map((list, i) => (
          <section key={i} className="card">
            <h2>
              {i
                ? "Operating expenses · ₹/year"
                : "Additional capital costs · ₹"}
            </h2>
            <div className="inputs">{list.map((k) => field(k, k))}</div>
          </section>
        ))}
      </div>
      <section className="card">
        <h2>Lifetime cash flow</h2>
        <div className="inputs">
          {field("years", "Horizon · years", 40, 1)}
          {field("loss", "Yearly degradation %", 100)}
          {field("esc", "Operating inflation %", 100)}
          {field("disc", "Discount rate %", 100)}
          {field("replace", "Replacement outlay ₹")}
          {field("when", "Replacement year", 40)}
        </div>
        <p>
          Blank optional costs and rates count as zero. Review every line.
          Supply capital costs, applicable tariffs and at least one annual
          expense to see net results. Value combines export revenue and avoided
          purchases. Assumes all energy is used or sold, constant prices and
          year-end flows. Excludes financing, income tax, curtailment and
          residual value.
        </p>
        {!valid && (
          <p role="alert">
            Check nonnegative amounts, capacity, percentages up to 100, whole
            years from 1 to 40, replacement timing and assistance no greater
            than cost.
          </p>
        )}
        {model && (
          <>
            <div className="metrics">
              {Object.entries({
                "Export revenue · Y1": rupee(
                  annual * (1 - n("share") / 100) * n("sell"),
                ),
                "Savings · Y1": rupee(
                  ((annual * n("share")) / 100) * n("retail"),
                ),
                "Net present value": rupee(model.npv),
                "First recovery": model.payback
                  ? "Year " + model.payback
                  : "Outside period",
                "Discounted cost / kWh": "₹" + fmt(model.costPerUnit),
              }).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            <Chart
              label="Cumulative pre-tax cash flow · ₹"
              line
              rows={[
                { period: "0", value: grant - capex },
                ...model.rows.map((r) => ({
                  period: String(r.year),
                  value: r.balance,
                })),
              ]}
            />
            <button
              onClick={() =>
                downloadCsv(
                  "project-cashflow.csv",
                  [
                    "Site",
                    "Period",
                    "Source",
                    "kWp",
                    "PR %",
                    "Capital INR",
                    "Grant INR",
                    "Year",
                    "kWh",
                    "Value INR",
                    "Expenses INR",
                    "Net INR",
                    "Cumulative INR",
                  ],
                  model.rows.map((r) => [
                    site.name,
                    site.start + "–" + site.end,
                    site.provenance.provider,
                    kw,
                    n("pr"),
                    capex,
                    grant,
                    r.year,
                    r.kwh,
                    r.revenue,
                    r.expense,
                    r.net,
                    r.balance,
                  ]),
                )
              }
            >
              Download cash flow CSV
            </button>
            <div className="row">
              <p>
                Total nominal pre-tax surplus after capital ·{" "}
                <b>{rupee(model.rows[model.rows.length - 1].balance)}</b>
              </p>
              <p>
                Year 1 monthly average net ·{" "}
                <b>{rupee(model.rows[0].net / 12)}</b>
              </p>
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Year",
                      "Energy kWh",
                      "Value ₹",
                      "Expenses ₹",
                      "Net ₹",
                      "Cumulative ₹",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {model.rows.map((r) => (
                    <tr key={r.year}>
                      {Object.values(r).map((x, i) => (
                        <td key={i}>{fmt(x, 0)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
