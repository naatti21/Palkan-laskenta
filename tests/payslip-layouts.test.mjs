import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parsePayslip as parseLines } from "../parser.js";
import { readDocument } from "../pdf-reader.js";
import { verifyPayslip } from "../payslip-verify.js";
import { normalizePayslipText } from "../payslip-layout.js";
import { makeBackup, parseBackupLearnedProfiles } from "../model.js";
import { layouts } from "./payslip-layouts/layouts.mjs";
import { makeLayoutPdf } from "./payslip-layouts/make-pdf.mjs";
import { makeTextPdf } from "./staging/pdf-helper.mjs";

const REQUIRED = ["payDate", "grossPay", "netPay", "ytdTaxableIncome"];

async function read(buffer) {
  const pdf = await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  return readDocument(pdf, OPS);
}

// The same two steps as processPdf in app.js.
function parsePayslip(text, options) {
  const parsed = parseLines(text, options);
  return options?.layout ? verifyPayslip(parsed, options.layout) : parsed;
}

// The same rule as canAutoAccept in app.js.
function savesWithoutAsking(parsed) {
  return parsed.documentType === "payslip" && parsed.verification?.ok !== false && !parsed.notices.some(n => n.level === "blocking") &&
    REQUIRED.every(key => parsed.fields[key].value != null && parsed.fields[key].confidence >= 0.95);
}

for (const layout of layouts) {
  test(`PDF-rakenne: ${layout.name}`, async () => {
    const page = await read(makeLayoutPdf(layout.pages));
    const parsed = parsePayslip(page.text, { layout: page });

    if (layout.outcome === "noText") {
      assert.equal(page.text.trim(), "");
      assert.equal(parsed.documentType, "unknown");
      return;
    }
    if (layout.outcome === "unknown") {
      assert.equal(parsed.documentType, "unknown");
      return;
    }
    assert.equal(savesWithoutAsking(parsed), layout.outcome === "saved", JSON.stringify(parsed.verification));
    for (const [key, value] of Object.entries(layout.expected ?? {})) {
      const field = parsed.fields[key];
      // A review may leave a value open, but must not suggest a wrong one.
      if (layout.outcome === "review" && (field.value == null || field.conflict)) continue;
      assert.equal(field.value, value, key);
    }
    for (const key of layout.uncertain ?? []) assert.ok(parsed.fields[key].confidence < 0.95, `${key} must be shown`);
    for (const key of layout.missing ?? []) assert.equal(parsed.fields[key].value, null, key);
  });
}

test("Aiemmin tuetut rakenteet lukevat samat arvot myös PDF:n sijaintitiedoilla", async () => {
  const folder = new URL("./fixtures/", import.meta.url);
  for (const name of (await readdir(folder)).filter(file => file.endsWith(".txt"))) {
    const text = (await readFile(new URL(name, folder), "utf8")).trimEnd().replaceAll("€", " ");
    const page = await read(makeTextPdf(text.split("\n")));
    const before = parsePayslip(text);
    const after = parsePayslip(page.text, { layout: page });
    assert.equal(after.documentType, before.documentType, name);
    // Most of these are extracts without every deduction, so their sums cannot be
    // proven and the user is asked. The complete table is saved as before.
    assert.equal(savesWithoutAsking(after), name === "legacy-table-2024.txt", name);
    for (const [key, field] of Object.entries(before.fields)) {
      if (field.value != null) assert.equal(after.fields[key].value, field.value, `${name}: ${key}`);
    }
    if (after.sourceProfile === before.sourceProfile) assert.deepEqual(after.structureSignals, before.structureSignals, name);
  }
});

test("Yhden sentin ero summissa estää automaattisen tallennuksen", async () => {
  const source = layouts.find(layout => layout.name === "ruotsinkielinen laskelma");
  for (const [from, to] of [["-248,20", "-248,21"], ["-248,20", "-248,19"]]) {
    const pages = JSON.parse(JSON.stringify(source.pages).replaceAll(from, to));
    const page = await read(makeLayoutPdf(pages));
    assert.equal(savesWithoutAsking(parsePayslip(page.text, { layout: page })), false, to);
  }
});

test("Vierekkäiset sarakkeet eivät yhdisty yhdeksi summaksi", () => {
  const parsed = parsePayslip("PALKKALASKELMA\nPalkkakausi 1.9.2026 - 14.9.2026\nMaksupäivä 25.9.2026\nMaksetaan 160 18,50");
  assert.notEqual(parsed.fields.netPay.value, 16018.5);
});

test("Palkkalajin nimi ratkaisee ennen numeroa", () => {
  const { payLines } = parsePayslip("3040 Kuukausipalkka 1,00 3 000,00 3 000,00\n4020 Ylityö 50 % vko 8,00 30,00 240,00\n5351 TAS-vp ja korvaus 8,00 22,78 182,24");
  assert.deepEqual(payLines.map(line => line.category), ["unknown", "overtime_50_weekly", "worktime_reduction"]);
});

test("Luvut ja päivämäärät saavat yhden kirjoitusasun", () => {
  const cases = [
    ["1.234,56", "1 234,56"], ["221,82-", "-221,82"], ["−45,00", "-45,00"], ["1\u202F234,56", "1 234,56"],
    ["1.–15.3.26", "1.3.2026 – 15.3.2026"], ["28.12.-3.1.2027", "28.12.2026 - 3.1.2027"], ["2026-05-15", "15.5.2026"],
    ["31/05/2026", "31.05.2026"],
    // Ambiguous or not a date: left as it is.
    ["05/06/2026", "05/06/2026"], ["45.13.26", "45.13.26"], ["1,50-2,00", "1,50-2,00"]
  ];
  for (const [input, expected] of cases) assert.equal(normalizePayslipText(input), expected);
  assert.equal(normalizePayslipText("4,200.00 15.08.26 100.00 -306.60"), "4 200,00 15.08.2026 100,00 -306,60");
});

test("Uuden rakenteen opittu profiili säilyy varmuuskopiossa", async () => {
  const source = layouts.find(layout => layout.name === "ruotsinkielinen laskelma");
  const page = await read(makeLayoutPdf(source.pages));
  const signals = [...parsePayslip(page.text, { layout: page }).structureSignals].sort();
  assert.ok(signals.length >= 3);
  const backup = makeBackup([], { learnedProfiles: [{ id: "p", signals: [...signals, "layout:period:Malli Henkilö"], confirmations: 1 }] });
  assert.deepEqual(parseBackupLearnedProfiles(JSON.parse(JSON.stringify(backup)))[0].signals, signals);
});
