import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { codedSlip } from "../payslip-corpus/coded.mjs";

// Invented payslips: two months with bank rows, holiday bonus and a bonus.
const slip = month => codedSlip({ month, year: 20000 + 2500 * month, pay: [
  ["20511 Työaikapankista käyttö 1,50 20,00", 30], ["55301 Lomaraha 50,00 2 400,00", 1200], ["40000 Tulospalkkio 160,00 1,37", 250]] });
const tab = (page, name) => page.locator(".tabs").getByRole("button", { name, exact: true });
const records = page => page.evaluate(async () => (await import("/storage.js")).getAllRecords());

async function open(page) {
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00+02:00"));
  await page.goto("/index.html");
  await expect(page.locator("#pdfInput")).toBeEnabled();
}
async function importPdf(page, buffer) {
  await page.evaluate(() => { document.querySelector("#status").textContent = ""; });
  await page.locator("#pdfInput").setInputFiles({ name: "synteettinen.pdf", mimeType: "application/pdf", buffer });
  await expect(page.locator("#resultSection")).toBeVisible();
  await expect(page.locator("#status")).not.toHaveText(/^$|^Luetaan/);
  await page.locator("#betaImportWorkspace").press("Escape");
  await expect(page.locator("#betaImportWorkspace")).toBeHidden();
}
async function analysis(page, topic) {
  await tab(page, "Analyysi").click();
  await page.locator(".beta-topic-nav").getByRole("button", { name: topic, exact: true }).click();
}
async function saveBalance(page, balance, date) {
  await page.locator("#bankOpenForm").click();
  await page.locator("#bankBalanceInput").fill(balance);
  await page.locator("#bankDateInput").fill(date);
  await page.locator("#bankSaveButton").click();
  await expect(page.locator("#bankForm")).toBeHidden();
}

test("bank entries, holiday bonus and bonus of an import show in Analyysi", async ({ page }) => {
  await open(page);
  await importPdf(page, slip(4).pdf());
  await analysis(page, "Ylityöt");
  await expect(page.locator("#bankSummary")).toContainText("Siirretty pankkiin5 h");
  await expect(page.locator("#bankSummary")).toContainText("Käytetty pankista1,5 h");
  await expect(page.locator("#bankSummary")).toContainText("1 / 1");
  await analysis(page, "Palkat");
  await expect(page.locator("#payRowHighlights")).toContainText(/Lomaraha1\s200,00/);
  await expect(page.locator("#payRowHighlights")).toContainText(/Palkkiot ja bonukset250,00/);
  await page.getByText("Näytä kaikki palkkalajit").click();
  await expect(page.locator("#payRowGroups")).toContainText("Eläkemaksu");
  await expect(page.locator("#payRowMissing")).toBeHidden();
});

test("the balance of a day is compared with the payslips and survives a backup", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await open(page);
  for (const month of [4, 5]) await importPdf(page, slip(month).pdf());
  await analysis(page, "Ylityöt");
  await expect(page.locator("#bankBalance")).toContainText("Kirjaa ensin yksi saldo");
  await saveBalance(page, "10:00", "2026-03-31");
  await page.locator("#bankTargetDate").fill("2026-04-14");
  await expect(page.locator(".bank-answer")).toContainText("13 h 30 min");
  await saveBalance(page, "13:00", "2026-04-14");
  await expect(page.locator("#bankAnchors")).toContainText("Laskelmien mukaan 13 h 30 min. Ero −0 h 30 min.");
  await page.getByRole("button", { name: "Korjaa saldo 14.4.2026" }).click();
  await page.locator("#bankBalanceInput").fill("13,5");
  await page.locator("#bankSaveButton").click();
  await expect(page.locator("#bankAnchors")).toContainText("Täsmää laskelmien kanssa.");
  await page.locator("#bankTargetDate").fill("2026-05-14");
  await expect(page.locator(".bank-answer")).toContainText("17 h 00 min");
  await expect(page.locator("#bankBalance")).toContainText("Laskelma puuttuu ajalta 15.4.2026–30.4.2026");

  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [topic, id] of [["Palkat", "payRowGroups"], ["Ylityöt", "bankSummary"]]) {
      await analysis(page, topic);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const card = page.locator(`section.card:has(#${id})`);
      if (id === "payRowGroups") await card.locator(".pay-row-all").evaluate(node => { node.open = true; });
      if (process.env.PRE_RETAIL_EVIDENCE_DIR) await card.screenshot({ path: `${process.env.PRE_RETAIL_EVIDENCE_DIR}/${id}-${width}.png` });
    }
  }

  await tab(page, "Asetukset").click();
  const waiting = page.waitForEvent("download");
  await page.locator("#exportButton").click();
  await page.evaluate(async () => (await import("/storage.js")).createIncomeSource("Keksitty työ"));
  const copy = await readFile(await (await waiting).path());
  page.on("dialog", dialog => dialog.accept());
  await page.locator("#clearButton").click();
  await expect(page.locator("#backupStatus")).toContainText("poistettu");
  expect(await page.evaluate(async () => (await import("/storage.js")).getBankAnchors())).toEqual([]);
  expect(await page.evaluate(async () => (await import("/storage.js")).getIncomeSources())).toEqual([]);
  await page.locator("#backupInput").setInputFiles({ name: "kopio.json", mimeType: "application/json", buffer: copy });
  await expect(page.locator("#backupStatus")).toContainText("2 työaikapankin saldoa");
  await analysis(page, "Ylityöt");
  await expect(page.locator("#bankAnchors")).toContainText("Täsmää laskelmien kanssa.");
  expect(errors).toEqual([]);
});

test("a payslip saved by the version that lost rows is completed from the same PDF", async ({ page }) => {
  await open(page);
  // Needs a question first, so the second reading proves that nothing is asked again.
  const odd = codedSlip({ month: 4, hidden: 4321, pay: [["55301 Lomaraha 50,00 2 400,00", 1200]] });
  await page.locator("#pdfInput").setInputFiles({ name: "synteettinen.pdf", mimeType: "application/pdf", buffer: odd.pdf() });
  await expect(page.locator("#reviewSection")).toBeVisible();
  await page.locator("#saveButton").click();
  await expect(page.locator("#reviewSection")).toBeHidden();
  await page.evaluate(async () => {
    const storage = await import("/storage.js");
    await storage.setSetting("learnedLayoutProfiles:v1", []);
    const [record] = await storage.getAllRecords();
    record.payLines = record.payLines.filter(line => !["55301", "90010"].includes(line.code));
    record.values.worktimeBankAddHours = null;
    record.parser.version = "0.5.0";
    const database = await storage.openDb();
    await new Promise(done => { const tx = database.transaction("payslips", "readwrite"); tx.objectStore("payslips").put(record); tx.oncomplete = done; });
  });
  await page.reload();
  await expect(page.locator("#pdfInput")).toBeEnabled();
  await analysis(page, "Palkat");
  await expect(page.locator("#payRowMissing")).toContainText("Yhdestä laskelmasta voi puuttua rivejä");
  await tab(page, "Seuranta").click();
  const before = await records(page);
  await importPdf(page, odd.pdf());
  await expect(page.locator("#status")).toContainText("Sen palkkarivit luettiin uudelleen");
  const after = await records(page);
  expect(after).toHaveLength(1);
  expect(after[0].id).toBe(before[0].id);
  expect(after[0].values).toEqual({ ...before[0].values, worktimeBankAddHours: -5 });
  expect(after[0].payLines.map(line => line.code)).toEqual(expect.arrayContaining(["55301", "90010"]));
  await analysis(page, "Palkat");
  await expect(page.locator("#payRowMissing")).toBeHidden();
});

test("a strange row is named once, known on every payslip and kept in a backup", async ({ page }) => {
  await open(page);
  for (const month of [4, 5]) await importPdf(page, codedSlip({ month, year: 20000 + 2500 * month, pay: [["70123 Kielilisä 45,00", 45]] }).pdf());
  await analysis(page, "Palkat");
  await expect(page.locator("#payRowCheck")).toContainText("Kaikki rivit löytyivät: 2 laskelmaa");
  const names = page.locator("#payRowNames");
  await names.getByText("Nimeä tunnistamattomat rivit (1)").click();
  await expect(names).toContainText("2 laskelmaa");
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.PRE_RETAIL_EVIDENCE_DIR) await page.locator("section.card:has(#payRowNames)").screenshot({ path: `${process.env.PRE_RETAIL_EVIDENCE_DIR}/payRowNames-${width}.png` });
  }
  await names.getByLabel(/^Kielilisä/).selectOption("shift");
  await expect(names).toContainText("Itse nimetyt rivit");
  await page.getByText("Näytä kaikki palkkalajit").click();
  await expect(page.locator("#payRowGroups")).toContainText(/Vuoro-, ilta-, yö- ja lauantailisät90,00/);

  await tab(page, "Asetukset").click();
  const waiting = page.waitForEvent("download");
  await page.locator("#exportButton").click();
  const copy = await readFile(await (await waiting).path());
  page.on("dialog", dialog => dialog.accept());
  await page.locator("#clearButton").click();
  await expect(page.locator("#backupStatus")).toContainText("poistettu");
  expect(await page.evaluate(async () => (await import("/storage.js")).getRowNames())).toEqual({});
  await page.locator("#backupInput").setInputFiles({ name: "kopio.json", mimeType: "application/json", buffer: copy });
  await expect(page.locator("#backupStatus")).toContainText("Palautus valmis");
  expect(await page.evaluate(async () => (await import("/storage.js")).getRowNames())).toEqual({ kielilisä: "shift" });
  // The stored payslip keeps what was read; the name is applied when it is shown.
  expect((await records(page)).flatMap(record => record.payLines).filter(line => line.label === "Kielilisä").map(line => line.category)).toEqual(["unknown", "unknown"]);
});
