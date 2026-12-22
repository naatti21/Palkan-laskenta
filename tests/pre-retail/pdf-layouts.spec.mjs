import { test, expect } from "@playwright/test";
import { layouts } from "../payslip-layouts/layouts.mjs";
import { makeLayoutPdf } from "../payslip-layouts/make-pdf.mjs";

const pdf = start => {
  const layout = layouts.find(item => item.name.startsWith(start));
  return { name: "synteettinen.pdf", mimeType: "application/pdf", buffer: makeLayoutPdf(layout.pages) };
};

async function open(page) {
  await page.goto("/index.html");
  await expect(page.locator("#pdfInput")).toBeEnabled();
}

test("another employer's payslip with period and year columns is read and saved", async ({ page }) => {
  await open(page);
  await page.locator("#pdfInput").setInputFiles(pdf("kuukausipalkka, sarakkeet"));
  await expect(page.locator("#status")).toContainText("tallennettiin automaattisesti");
  await expect(page.locator("#resultSection")).toContainText("2 208,22");
});

test("a payslip without a year total asks only for it and explains why", async ({ page }) => {
  await open(page);
  await page.locator("#pdfInput").setInputFiles(pdf("pienen työnantajan"));
  await expect(page.locator("#reviewSection")).toBeVisible();
  await expect(page.locator("#reviewGrid input")).toHaveCount(1);
  await expect(page.locator('#reviewGrid label:has(input[data-key="ytdTaxableIncome"])')).toContainText("Laske yhteen tämän vuoden bruttopalkat");
  await page.locator('#reviewGrid input[data-key="ytdTaxableIncome"]').fill("22000,00");
  await page.locator("#saveButton").click();
  await expect(page.locator("#status")).toContainText("Korjaus tallennettu");
});

test("a scanned payslip is called an image, and the next file gets its own message", async ({ page }) => {
  await open(page);
  await page.locator("#pdfInput").setInputFiles(pdf("skannattu"));
  await expect(page.locator("#unknownSection h2")).toHaveText("Tämä PDF on kuva");
  await page.screenshot({ path: test.info().outputPath("kuva.png") });
  await page.locator("#pdfInput").setInputFiles(pdf("lasku"));
  await expect(page.locator("#unknownSection h2")).toHaveText("Tämä ei vaikuta palkkalaskelmalta");
});

test.describe("an older browser", () => {
  test.use({ serviceWorkers: "block" });
  test("a payslip is read without the newest JavaScript functions", async ({ page }) => {
    const remove = "for (const type of [Map, WeakMap]) { delete type.prototype.getOrInsert; delete type.prototype.getOrInsertComputed; } delete Math.sumPrecise; delete Promise.try; delete Uint8Array.prototype.toHex; delete Uint8Array.fromBase64;";
    await page.addInitScript(remove);
    let workers = 0;
    await page.route("**/pdf.worker.min.mjs", async route => {
      const response = await route.fetch();
      workers++;
      await route.fulfill({ response, body: `${remove}\n${await response.text()}` });
    });
    await open(page);
    await page.locator("#pdfInput").setInputFiles(pdf("kuukausipalkka, sarakkeet"));
    await expect(page.locator("#status")).toContainText("tallennettiin automaattisesti");
    expect(workers).toBeGreaterThan(0);
  });
});
