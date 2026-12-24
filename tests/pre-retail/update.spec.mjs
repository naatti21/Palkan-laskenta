import { test, expect } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";

const workerPath = "_pre-retail/sw.js";
const notice = page => page.locator("#retailUpdate");
const caches = page => page.evaluate(async () => (await window.caches.keys()).filter(key => key.startsWith("palkka-pre-retail-v-")));

test("a new version is offered and switched on while another tab is open", async ({ page, context }) => {
  const worker = await readFile(workerPath, "utf8");
  const config = JSON.parse(worker.split("\n")[0].slice("const CONFIG = ".length, -1));
  try {
    await page.goto("/");
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.locator('.tabs [data-view-target="tracking"]')).toBeEnabled();
    // The first installation is not an update.
    await expect(notice(page)).toBeHidden();
    await expect(notice(other)).toBeHidden();

    await writeFile(workerPath, worker.replace(config.revision, "next-version"));
    await page.reload();
    await expect(notice(page)).toBeVisible();
    await expect(notice(other)).toBeVisible();
    expect(await caches(page)).toHaveLength(2);
    for (const width of [320, 360, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      const box = await page.locator("#retailUpdateNow").boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    // The other tab may hold an open review, so only its own tap reloads it.
    await other.evaluate(() => { window.stillHere = true; });
    await page.getByRole("button", { name: "Päivitä", exact: true }).click();
    await expect.poll(() => caches(page).catch(() => [])).toEqual(["palkka-pre-retail-v-next-version"]);
    await expect(page.locator('.tabs [data-view-target="tracking"]')).toBeEnabled();
    await expect(notice(page)).toBeHidden();
    expect(await other.evaluate(() => window.stillHere)).toBe(true);
    await expect(notice(other)).toBeVisible();
    await other.getByRole("button", { name: "Päivitä", exact: true }).click();
    await expect(notice(other)).toBeHidden();
    expect(await other.evaluate(() => window.stillHere)).toBeUndefined();
  } finally {
    await writeFile(workerPath, worker);
  }
});

test("an app that stays open finds a new version when it is shown again", async ({ page }) => {
  const worker = await readFile(workerPath, "utf8");
  const config = JSON.parse(worker.split("\n")[0].slice("const CONFIG = ".length, -1));
  try {
    await page.goto("/");
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await writeFile(workerPath, worker.replace(config.revision, "next-version"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(notice(page)).toBeVisible();
  } finally {
    await writeFile(workerPath, worker);
  }
});
