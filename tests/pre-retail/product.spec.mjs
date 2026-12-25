import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const tab = (page, name) => page.getByRole("button", {name, exact: true});
const records = page => page.evaluate(async () => (await import("/storage.js")).getAllRecords());

async function open(page, time = "2026-12-22T12:00:00+02:00") {
  await page.clock.setFixedTime(new Date(time));
  await page.goto("/");
  await expect(page.locator("#retailDemoStart")).toBeEnabled();
}

test("example mode never touches the user's own database or the old local history", async ({page}) => {
  await open(page);
  // The first start may still be reading the old history, and it would remove the one written below.
  await page.waitForFunction(async () => (await import("/storage.js")).getSetting("legacyLocalStorageMigrated"));
  // One own payslip, then back to an empty view is not possible, so enter example mode by its flag.
  await page.evaluate(async () => {
    const { migrateLegacyRecord } = await import("/model.js");
    const { mergeManyRecords, setSetting } = await import("/storage.js");
    await mergeManyRecords([migrateLegacyRecord({id: "own", recordSchemaVersion: 3,
      values: {payDate: "2026-12-15", grossPay: 3000, netPay: 2100}})]);
    await setSetting("legacyLocalStorageMigrated", false);
    localStorage.setItem("palkka-pwa-proto:v1", "[]");
    sessionStorage.setItem("palkka-demo", "1");
  });
  await page.reload();
  await expect(page.locator("#retailDemoBanner")).toBeVisible();
  await expect(page.locator(".home-hero")).toContainText("Esimerkkityö");
  // A real payslip must not disappear into the example database.
  await expect(page.locator("#betaImportOpen")).toBeHidden();
  expect((await records(page)).every(row => row.id.startsWith("demo-"))).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("palkka-pwa-proto:v1"))).toBe("[]");
  await tab(page, "Asetukset").click();
  await expect(page.locator("#importButton")).toBeHidden();
  await expect(page.locator("#clearButton")).toBeHidden();
  await page.locator("#retailDemoEnd").click();
  await expect(page.locator("#retailDemoBanner")).toBeHidden();
  await expect.poll(async () => (await records(page)).map(row => row.id)).toEqual(["own"]);
});

test("example mode opens from the first screen, survives a reload and fills Laskuri", async ({page}) => {
  await open(page);
  await page.locator("#retailDemoStart").click();
  await expect(page.locator(".home-hero")).toBeVisible();
  await expect(page.locator(".home-next")).toContainText("10 päivän päästä");
  await expect(page.locator("#taxCardPercent")).toContainText("%");
  await page.reload();
  await expect(page.locator("#retailDemoBanner")).toBeVisible();
  await tab(page, "Laskuri").click();
  await expect(page.frameLocator("#plannerFrame").locator("#baseGross")).toHaveValue(/^3\d{4}/);
  await page.locator("#retailDemoEnd").click();
  await tab(page, "Seuranta").click();
  await expect(page.locator("#retailWelcome")).toBeVisible();
});

test("home chart reads a month, the year switches and history groups by month", async ({page}) => {
  await open(page);
  await page.locator("#retailDemoStart").click();
  await expect(page.locator(".home-bar")).toHaveCount(12);
  await page.getByRole("button", {name: /^kesäkuu: netto/}).click();
  await expect(page.locator(".home-reading")).toContainText("Kesäkuu: netto");
  await page.locator("#dashboardYear").selectOption("2025");
  await expect(page.locator(".home-year h2")).toHaveText("Vuosi 2025");
  await tab(page, "Historia").click();
  await expect(page.locator(".retail-history-month")).toHaveCount(12);
  await page.getByRole("button", {name: "Kalenteri", exact: true}).click();
  await expect(page.locator(".retail-history-month").first()).toBeHidden();
});

test("payslips export as a spreadsheet table", async ({page}) => {
  await open(page);
  await page.locator("#retailDemoStart").click();
  await expect(page.locator(".home-hero")).toBeVisible();
  await tab(page, "Asetukset").click();
  const download = page.waitForEvent("download");
  await page.locator("#csvButton").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("palkka-esimerkki-2026-12-22.csv");
  const lines = (await readFile(await file.path(), "utf8")).trimEnd().split("\r\n");
  expect(lines).toHaveLength((await records(page)).length + 1);
});

test("tax card reminder shows around the new year only and stays dismissed", async ({page}) => {
  await open(page, "2026-11-30T12:00:00+02:00");
  await page.locator("#retailDemoStart").click();
  await expect(page.locator(".home-hero")).toBeVisible();
  await expect(page.locator(".home-notice")).toBeHidden();
  await page.clock.setFixedTime(new Date("2026-12-01T12:00:00+02:00"));
  await page.reload();
  await expect(page.locator(".home-notice")).toBeVisible();
  await page.getByRole("button", {name: "Piilota verokorttimuistutus"}).click();
  await page.reload();
  await expect(page.locator(".home-hero")).toBeVisible();
  await expect(page.locator(".home-notice")).toBeHidden();
});

test("tax card reminder opens the year it names, also in January", async ({page}) => {
  await open(page, "2027-01-10T12:00:00+02:00");
  await page.locator("#retailDemoStart").click();
  await page.getByRole("button", {name: "Suunnittele vuosi 2027"}).click();
  const year = page.frameLocator("#plannerFrame").locator("#planYear");
  await expect(year).toBeVisible();
  await expect(year).toHaveValue("2027");
});

test("the new home view fits phones and desktop, and its text has enough contrast", async ({page}) => {
  await open(page);
  await page.locator("#retailDemoStart").click();
  await expect(page.locator(".home-hero")).toBeVisible();
  await page.addScriptTag({path: (await import("node:module")).createRequire(import.meta.url).resolve("axe-core/axe.min.js")});
  for (const width of [320, 360, 390, 430, 768, 1000, 1280]) {
    await page.setViewportSize({width, height: 860});
    const wide = await page.evaluate(() => [...document.querySelectorAll('[data-view="tracking"] *')]
      .filter(el => el.getClientRects().length && el.getBoundingClientRect().right > innerWidth + 1).map(el => el.className || el.id));
    expect(wide, String(width)).toEqual([]);
  }
  await page.setViewportSize({width: 390, height: 860});
  const violations = await page.evaluate(async () => (await axe.run('[data-view="tracking"]',
    {runOnly: ["color-contrast", "button-name", "link-name", "aria-allowed-attr"]})).violations
    .map(item => [item.id, item.nodes.map(node => node.target)]));
  expect(violations).toEqual([]);
});
