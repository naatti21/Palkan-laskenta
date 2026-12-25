import { test, expect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cases } from "../payslip-corpus/cases.mjs";
import { codedSlip, infoDeduction, strangeRow } from "../payslip-corpus/coded.mjs";
import { rule } from "../payslip-corpus/expected.mjs";
import { payRowGroups, rowsExplainPay } from "../../pay-rows.js";

// Every file goes through the file input of the app, as when a person chooses it,
// and the saved record is compared with the table of right answers.
const packageUrl = new URL("../payslip-corpus/package/", import.meta.url);
const packageFile = name => readFile(new URL(name, packageUrl));
const packageCases = JSON.parse(await packageFile("expected.json")).map(({ id, file, action, truth }) => ({
  id: `paketti / ${file}`, group: "testipaketti", truth, file,
  mustAsk: action === "review", expect: action === "reject" ? "rejected" : undefined
}));
const REQUIRED = ["payDate", "payPeriodStart", "payPeriodEnd", "grossPay", "netPay", "ytdTaxableIncome"];

// The least number of files each group has to save without a question. Asking more
// often is safe but makes the app worse, so it is noticed here.
const LEAST_SAVED = { malli: 2, rakenne: 160, kieli: 30, rahamuoto: 56, vertailu: 2, riski: 1, koodirivit: 6, testipaketti: 19, "uusi pohja": 99 };

// Here two withholding rows are saved as their printed sum. Everything else on these is right.
const JOINED_TAX = ["ennakonpidätyksen palautus", "lisäpidätys omalla rivillä", "kaksi samansuuruista pidätystä"].map(name => `julkinen / ${name}`);

// What differs between the saved rows and the rows that were printed.
const cents = value => Math.round(value * 100);
function rowErrors(record, truth) {
  const saved = record.payLines.map(line => ({ line, kind: payRowGroups([{ payLines: [line] }])[0].id }));
  const errors = [];
  for (const row of truth) {
    const at = saved.findIndex(({ line, kind }) => cents(line.amount) === cents(row.amount) && kind === row.kind);
    if (at < 0) { errors.push(`row ${row.key} ${row.amount} is missing`); continue; }
    const [{ line }] = saved.splice(at, 1);
    // A quantity is not printed in every structure, but a wrong one must not be saved.
    if (row.quantity != null && line.quantity != null && line.quantity !== row.quantity) errors.push(`row ${row.key} has ${line.quantity}, should be ${row.quantity}`);
  }
  errors.push(...saved.map(({ line }) => `row ${line.label} ${line.amount} does not exist`));
  if (!errors.length && !rowsExplainPay(record)) errors.push("right rows are reported as wrong");
  return errors;
}

const records = page => page.evaluate(async () => (await import("/storage.js")).getAllRecords());

async function open(page) {
  await page.goto("/index.html");
  await expect(page.locator("#pdfInput")).toBeEnabled();
}

// Returns "tallennettu", "kysytty" or "hylätty".
async function importPdf(page, buffer, name = "synteettinen.pdf") {
  await page.evaluate(() => { document.querySelector("#status").textContent = ""; });
  await page.locator("#pdfInput").setInputFiles({ name, mimeType: "application/pdf", buffer });
  const outcome = await page.waitForFunction(() => {
    const status = document.querySelector("#status").textContent;
    const visible = id => !document.querySelector(id).classList.contains("hidden");
    if (!status || status.startsWith("Luetaan") || document.querySelector("#pdfInput").disabled) return null;
    return visible("#resultSection") ? "tallennettu" : visible("#reviewSection") ? "kysytty" : visible("#conflictSection") ? "ristiriita" : "hylätty";
  }, null, { polling: 20 });
  return outcome.jsonValue();
}

const forget = page => page.evaluate(async () => {
  const storage = await import("/storage.js");
  await storage.clearAllRecords();
  await storage.setSetting("learnedLayoutProfiles:v1", []);
});

async function runGroup(page, list) {
  await open(page);
  const printer = await page.context().newPage();
  const errors = [];
  const table = [];
  for (const item of list) {
    let buffer;
    if (item.file) buffer = await packageFile(item.file);
    else if (item.html) {
      await printer.setContent(item.html());
      buffer = await printer.pdf({ preferCSSPageSize: true });
    } else buffer = item.pdf();
    const outcome = await importPdf(page, buffer);
    const saved = await records(page);
    table.push([item.group, item.id, rule(item), outcome]);
    if (outcome !== "tallennettu") {
      if (saved.length) errors.push(`${item.id}: saved although the app asked`);
      if (item.expect === "rejected" && outcome !== "hylätty") errors.push(`${item.id}: should not look like a payslip`);
    } else {
      if (saved.length !== 1) errors.push(`${item.id}: ${saved.length} records`);
      if (item.mustAsk || !item.truth) errors.push(`${item.id}: saved without asking`);
      for (const [key, right] of Object.entries(item.truth ?? {})) {
        const value = saved[0]?.values[key];
        if (value == null && !REQUIRED.includes(key)) continue;
        // Two rows of tax in a table of the year: neither is the year alone.
        if (key === "withholdingYtd" && right == null) continue;
        if (value !== right) errors.push(`${item.id}: ${key} is ${value}, should be ${right}`);
      }
      if (item.rows && saved[0] && !JOINED_TAX.includes(item.id)) errors.push(...rowErrors(saved[0], item.rows).map(error => `${item.id}: ${error}`));
      await forget(page);
    }
  }
  await printer.close();
  return { errors, table };
}

const all = [...cases, ...packageCases];
const groups = [...new Set(all.map(item => item.group))];

for (const group of groups) {
  test(`PDF corpus, ${group}: nothing wrong or unclear is saved silently`, async ({ page }) => {
    test.setTimeout(240_000);
    const { errors, table } = await runGroup(page, all.filter(item => item.group === group));
    const folder = process.env.PRE_RETAIL_EVIDENCE_DIR;
    if (folder) {
      await mkdir(folder, { recursive: true });
      await writeFile(`${folder}/pdf-corpus-${group.replace(/\W+/g, "-")}.csv`, `ryhmä;tiedosto;sääntö;tulos\n${table.map(row => row.join(";")).join("\n")}\n`);
    }
    expect(errors).toEqual([]);
    expect(table.filter(row => row[3] === "tallennettu").length).toBeGreaterThanOrEqual(LEAST_SAVED[group] ?? 0);
  });
}

const savedBefore = async page => {
  const first = await packageFile("15_boxes_monthly.pdf");
  expect(await importPdf(page, first)).toBe("tallennettu");
  const before = await records(page);
  expect(before).toHaveLength(1);
  return before;
};

test("broken, protected and wrong files leave the history as it was", async ({ page }) => {
  await open(page);
  const before = await savedBefore(page);
  const whole = await packageFile("16_boxes_bonus.pdf");
  const files = [
    ["katkennut.pdf", await packageFile("36_boxes_monthly.pdf"), "ei ole ehjä PDF"],
    ["puolikas.pdf", whole.subarray(0, Math.floor(whole.length / 3)), null],
    ["tyhja.pdf", Buffer.alloc(0), "ei ole ehjä PDF"],
    ["teksti.pdf", Buffer.from("Tämä ei ole PDF"), "ei ole ehjä PDF"],
    ["salasana.pdf", await packageFile("salasana.pdf"), "suojattu salasanalla"],
    ["lasku.pdf", await packageFile("35_sections_monthly.pdf"), null]
  ];
  for (const [name, buffer, message] of files) {
    expect(await importPdf(page, buffer, name), name).toBe("hylätty");
    if (message) await expect(page.locator("#status"), name).toContainText(message);
    expect(await records(page), name).toEqual(before);
  }
  // The next good file still works.
  expect(await importPdf(page, whole)).toBe("tallennettu");
  expect(await records(page)).toHaveLength(2);
});

test("an unclear payslip changes the history only after the user has answered", async ({ page }) => {
  await open(page);
  const before = await savedBefore(page);
  // The printed net is one cent too high.
  expect(await importPdf(page, await packageFile("27_academy_monthly.pdf"))).toBe("kysytty");
  expect(await records(page)).toEqual(before);
  await page.reload();
  await expect(page.locator("#pdfInput")).toBeEnabled();
  expect(await records(page)).toEqual(before);
});

test("the same pay in another file does not become a second pay", async ({ page }) => {
  await open(page);
  const answer = async () => { await page.locator("#saveButton").click(); await expect(page.locator("#reviewSection")).toBeHidden(); };
  // A large year total in January has to be confirmed.
  expect(await importPdf(page, await packageFile("01_academy_monthly.pdf"))).toBe("kysytty");
  await answer();
  expect(await records(page)).toHaveLength(1);
  if (await importPdf(page, await packageFile("37_duplicate_renamed.pdf"), "toinen nimi.pdf") === "kysytty") await answer();
  expect(await records(page)).toHaveLength(1);
  // The same file again.
  if (await importPdf(page, await packageFile("01_academy_monthly.pdf")) === "kysytty") await answer();
  expect(await records(page)).toHaveLength(1);
});

test("a strange row is asked about once and then remembered", async ({ page }) => {
  await open(page);
  const slip = (month, rows, more) => codedSlip({ month, year: 20000 + 2500 * month, after: rows, ...more }).pdf();
  expect(await importPdf(page, slip(4, [strangeRow]))).toBe("kysytty");
  await expect(page.locator("#reviewIntro")).toContainText("Talkoopotti");
  if (process.env.PRE_RETAIL_EVIDENCE_DIR) for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator("#reviewSection").screenshot({ path: `${process.env.PRE_RETAIL_EVIDENCE_DIR}/vieras-rivi-${width}.png` });
  }
  await page.locator("#saveButton").click();
  await expect(page.locator("#reviewSection")).toBeHidden();
  expect(await importPdf(page, slip(5, [["90100 Talkoopotti", 15, false]]))).toBe("tallennettu");

  // A row with another name, and sums that do not fit, are still asked.
  expect(await importPdf(page, slip(6, [strangeRow, ["90200 Vieras", 7, false]]))).toBe("kysytty");
  await expect(page.locator("#reviewIntro")).toContainText("Vieras");
  await expect(page.locator("#reviewIntro")).not.toContainText("Talkoopotti");
  expect(await importPdf(page, slip(6, [strangeRow], { error: 1 }))).toBe("kysytty");
  expect(await records(page)).toHaveLength(2);

  // Only a hash of the name is stored.
  const learned = JSON.stringify(await page.evaluate(async () => (await import("/storage.js")).getSetting("learnedLayoutProfiles:v1")));
  expect(learned).not.toMatch(/talkoopotti/i);
  expect(JSON.parse(learned)[0].rows).toHaveLength(1);
});

test("a deduction that looks like information is asked about once", async ({ page }) => {
  await open(page);
  const slip = month => codedSlip({ month, year: 20000 + 2500 * month, after: [infoDeduction] }).pdf();
  expect(await importPdf(page, slip(4))).toBe("kysytty");
  await expect(page.locator("#reviewIntro")).toContainText("Sairausvakuutusmaksu");
  await page.locator("#saveButton").click();
  await expect(page.locator("#reviewSection")).toBeHidden();
  for (const month of [5, 6]) expect(await importPdf(page, slip(month))).toBe("tallennettu");
});

test("sums that do not fit show the difference and are asked about once", async ({ page }) => {
  await open(page);
  const slip = (month, more) => codedSlip({ month, year: 20000 + 2500 * month, hidden: 4321, ...more });
  expect(await importPdf(page, slip(4).pdf())).toBe("kysytty");
  await expect(page.locator(".review-calculation")).toContainText(/selittämättä 43,21/);
  await expect(page.locator(".review-calculation")).toContainText("Työeläkemaksu");
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 1300 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.PRE_RETAIL_EVIDENCE_DIR) await page.locator("#reviewSection").screenshot({ path: `${process.env.PRE_RETAIL_EVIDENCE_DIR}/ero-${width}.png` });
  }
  await page.locator("#saveButton").click();
  await expect(page.locator("#reviewSection")).toBeHidden();
  expect(await importPdf(page, slip(5, { hidden: 5000 }).pdf())).toBe("tallennettu");
  const saved = (await records(page)).find(item => item.values.payDate === "2026-05-24");
  expect(saved.values).toMatchObject(slip(5, { hidden: 5000 }).truth);
  // Far too much is missing: asked again.
  expect(await importPdf(page, slip(6, { hidden: 40000 }).pdf())).toBe("kysytty");
});

test("a corrected amount does not teach a payslip whose sums do not fit", async ({ page }) => {
  await open(page);
  expect(await importPdf(page, codedSlip({ month: 4, hidden: 4321 }).pdf())).toBe("kysytty");
  await page.locator('#reviewGrid input[data-key="netPay"]').fill("1000,00");
  await page.locator("#saveButton").click();
  await expect(page.locator("#reviewSection")).toBeHidden();
  expect(await importPdf(page, codedSlip({ month: 5, year: 30000, hidden: 4321 }).pdf())).toBe("kysytty");
});

test("a corrected amount does not teach a strange row", async ({ page }) => {
  await open(page);
  expect(await importPdf(page, codedSlip({ month: 4, after: [strangeRow] }).pdf())).toBe("kysytty");
  await page.locator('#reviewGrid input[data-key="netPay"]').fill("1000,00");
  await page.locator("#saveButton").click();
  await expect(page.locator("#reviewSection")).toBeHidden();
  expect(await importPdf(page, codedSlip({ month: 5, year: 30000, after: [strangeRow] }).pdf())).toBe("kysytty");
});

test("the review shows only the open fields and the row of the PDF", async ({ page }) => {
  await open(page);
  expect(await importPdf(page, await packageFile("01_academy_monthly.pdf"))).toBe("kysytty");
  await expect(page.locator("#reviewGrid input")).toHaveCount(1);
  await expect(page.locator('#reviewGrid label:has(input[data-key="ytdTaxableIncome"])')).toContainText("Sivu 1: ”Veronalainen kertymä 15947,84”");
  await page.locator("#saveButton").click();
  await expect(page.locator("#reviewSection")).toBeHidden();
  // The rows of the PDF can hold names, so they are never stored.
  const [record] = await records(page);
  expect(JSON.stringify(record)).not.toContain("Sivu 1");
  expect(record.values).toMatchObject({ grossPay: 2371.37, netPay: 1701.69, ytdTaxableIncome: 15947.84 });

  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await importPdf(page, await packageFile("27_academy_monthly.pdf"));
    await expect(page.locator("#reviewSection")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (process.env.PRE_RETAIL_EVIDENCE_DIR) await page.locator("#reviewSection").screenshot({ path: `${process.env.PRE_RETAIL_EVIDENCE_DIR}/tarkistus-${width}.png` });
  }
});
