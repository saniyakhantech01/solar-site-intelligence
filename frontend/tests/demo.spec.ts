import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", (route) => route.abort());
});
test("demo screening, saved reports, exports and calculator", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Switch theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .getByRole("link", { name: "Explore Map", exact: true })
    .last()
    .click();
  if (page.viewportSize()!.width <= 760)
    await page.getByRole("button", { name: "Filters" }).click();
  await page.getByLabel("Search location").fill("Bhuj");
  if (page.viewportSize()!.width <= 760)
    await page.getByText("Show map").click();
  await expect(page.getByRole("heading", { name: "Bhuj" })).toBeVisible();
  await page.getByText("Analyse location").click();
  await expect(page.getByText("Score evidence")).toBeVisible();
  await expect(page.getByText("Data quality")).toBeVisible();
  await page.getByText("Save site").click();
  await page.getByLabel("Period", { exact: true }).selectOption("Annual");
  const download = page.waitForEvent("download");
  await page.getByText("CSV", { exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/csv$/);
  await page.getByText("Explain", { exact: true }).click();
  await expect(page.getByText("Data-backed explanation")).toBeVisible();
  await page.getByText("Compare", { exact: true }).click();
  await expect(page.getByRole("table")).toContainText("Bhuj");
  await page.goto("/#calculator");
  await page.getByRole("button", { name: "5 MWp", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "Capacity", exact: true }),
  ).toHaveValue("5000");
  await page.getByLabel("Saved sites").click();
  await expect(page.getByText("Bhuj")).toBeVisible();
  await page.getByText("Remove", { exact: true }).click();
  await expect(page.getByText(/Open a report/)).toBeVisible();
});
test("home preview and site selection", async ({ page }, info) => {
  await page.goto("/");
  await page.getByLabel("Preview location").selectOption("3");
  await page.screenshot({
    path: "../screenshots/" + info.project.name + ".png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations.filter((v) => v.impact === "critical")).toEqual([]);
  await page.getByText("Try Demo").click();
  await expect(page.getByRole("heading", { name: "Pune" })).toBeVisible();
});
test("failed dataset loads show an error", async ({ page }) => {
  await page.route("**/demo.json", (route) => route.fulfill({ status: 503 }));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("unavailable");
});
