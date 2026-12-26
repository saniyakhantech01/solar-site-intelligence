import { test, expect } from "@playwright/test";
import fs from "node:fs";
test("live path with mocked services never fetches a demo fixture", async ({
  page,
}) => {
  const fixture = JSON.parse(fs.readFileSync("tests/fixture.json", "utf8"))[0];
  let demo = false;
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/demo.json", (r) => {
    demo = true;
    return r.abort();
  });
  await page.route("**/api/v1/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("/health")) return r.fulfill({ json: { status: "ok" } });
    if (path.endsWith("/search"))
      return r.fulfill({
        json: [
          {
            id: 1,
            name: "Test City",
            country: "India",
            latitude: 25,
            longitude: 70,
          },
        ],
      });
    if (path.endsWith("/forecast")) return r.fulfill({ status: 502 });
    if (path.endsWith("/location"))
      return r.fulfill({
        json: {
          ...fixture,
          ...r.request().postDataJSON(),
          provenance: { ...fixture.provenance, provider: "Mock history" },
        },
      });
    if (path.endsWith("/terrain"))
      return r.fulfill({
        json: {
          elevations: Array(25).fill(1),
          timestamp: "2025-01-01",
          relief: 0,
          meanGrade: 0,
          maxGrade: 0,
          source: "Mock terrain",
        },
      });
    return r.fulfill({ json: { available: false } });
  });
  await page.goto("/");
  await expect(page.getByText(/Weather unavailable/)).toBeVisible();
  await page.getByLabel("Find city or district").fill("Test");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("button", { name: /Test City/ }).click();
  await page.getByRole("button", { name: /Open full report/ }).click();
  await expect(page.getByRole("heading", { name: "Test City" })).toBeVisible();
  await expect(page.getByText(/Mock terrain/)).toBeVisible();
  await page
    .getByRole("link", { name: /Project economics/ })
    .first()
    .click();
  await page.getByLabel("Base installed").fill("60000");
  await page.getByLabel("Export tariff").fill("3");
  await page.getByLabel("Land lease").fill("100000");
  await expect(page.getByText("Net present value")).toBeVisible();
  await page.getByText("Screen candidates", { exact: true }).click();
  await expect(page.getByText(/of 1 meet/)).toBeVisible();
  expect(demo).toBe(false);
});
