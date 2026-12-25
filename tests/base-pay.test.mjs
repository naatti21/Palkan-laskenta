import test from "node:test";
import assert from "node:assert/strict";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parsePayslip } from "../parser.js";
import { readDocument } from "../pdf-reader.js";
import { basePayMonths, basePayReport, payGaps, premiumRoles, splitPay } from "../base-pay.js";
import { fillFromSamePdf } from "../model.js";
import { BASE_PREMIUM, mayMissRows, nameRows, rowsExplainPay, safeRowNames } from "../pay-rows.js";
import { gapTexts, payLevel } from "../pre-retail/base-pay-view.mjs";
import { calculate, rowsOf as corpusRows, scenarios } from "./payslip-corpus/ledger.mjs";
import { codedSlip } from "./payslip-corpus/coded.mjs";

// Every amount and name is invented.
const line = (label, quantity, unitPrice, amount) => ({ label, quantity, unitPrice, amount });
const record = (payLines, values = {}, more = {}) => ({ id: values.payDate ?? "x", payLines, incomeSourceId: "a", parser: { version: "test", rowGap: 0, netGap: 0 },
  values: { payDate: "2026-04-24", payPeriodStart: "2026-04-06", payPeriodEnd: "2026-04-19", grossPay: payLines.reduce((total, row) => total + row.amount, 0), ...values }, ...more });
const split = (item, all = [item], names = {}) => splitPay(item, premiumRoles(all, names));
const piecework = [line("Urakkatyö", 80, 20, 1600), line("Koneenkäyttöpalkkio", 80, 3, 240), line("Ylityö 100 % vrk", 4, 25, 100), line("Ylityö 50 % vko", 8, 25, 100),
  line("Sunnuntaityö", 4, 25, 100), line("Iltavuorolisä", 20, 1.4, 28), line("Arkipyhäkorvaus", 8, 25, 200), line("Tulospalkkio", null, null, 300)];

test("samoilta tunneilta maksettu palkkio on peruspalkkaa ja kertaerä bonus, ilman nimiluetteloa", () => {
  const roles = premiumRoles([record(piecework)]);
  assert.deepEqual([...roles.values()].map(({ label, role, why }) => [label, role, why]), [["Koneenkäyttöpalkkio", "base", "hours"], ["Tulospalkkio", "bonus", "rare"]]);
});

test("ylityötuntien peruspalkka vähennetään, kun ylityörivi on pelkkä korotus", () => {
  const result = split(record(piecework, { kta: 25 }));
  assert.equal(result.overtimeHours, 12);
  assert.equal(result.rate, 23);
  assert.equal(result.parts.overtimeBase, 276);
  // 1600 + 240 − 12 × 23 + 200
  assert.equal(result.regular, 1764);
  assert.equal(result.parts.bonus, 300);
  const { overtimeBase, ...parts } = result.parts;
  assert.equal(Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * 100) / 100, result.record.values.grossPay);
});

test("ylityörivi, jossa on koko palkka, ei vähennä perustyötä", () => {
  const result = split(record([line("Tuntipalkka", 151.5, 18.74, 2839.11), line("Ylityö 50 %", 6.25, 28.11, 175.69), line("Ylityö 100 %", 3, 37.48, 112.44)]));
  assert.equal(result.overtimeHours, 0);
  assert.equal(result.regular, 2839.11);
  assert.equal(result.parts.overtime, 288.13);
});

test("ylityön oma peruspalkkarivi ei vähene kahdesti", () => {
  const result = split(record([line("Tuntipalkka", 72, 20, 1440), line("Ylityö perusosa", 8, 20, 160), line("Ylityö 50 %", 8, 10, 80)]));
  assert.equal(result.regular, 1440);
  assert.equal(result.parts.overtime, 240);
});

test("kuukausipalkka on perusansio sellaisenaan", () => {
  const result = split(record([line("Kuukausipalkka", null, null, 3120), line("Ylityö 50 %", 5, 10, 50)]));
  assert.equal(result.regular, 3120);
  assert.equal(result.monthly, 3120);
});

test("epävarma laskelma jää pois eikä muutu nollaksi", () => {
  assert.deepEqual([split(record(piecework, {}, { parser: { rowGap: 12.5, netGap: 0 } }))].map(({ regular, problem }) => [regular, problem]), [[null, "rows"]]);
  assert.equal(split(record([line("Tuntipalkka", 80, 20, 1600), line("Ylityö 50 %", null, null, 80)])).problem, "hours");
  assert.equal(split(record([line("Ylityö 50 %", 90, 10, 900), line("Tuntipalkka", 80, 20, 1600)])).problem, "hours");
  assert.equal(split(record([line("Tulospalkkio", null, null, 500)])).problem, "work");
});

test("vakiona toistuva palkkio kuuluu peruspalkkaan, vaihteleva kysytään ja käyttäjä päättää", () => {
  const slips = [0, 1, 2, 3, 4].map(index => record([line("Kuukausipalkka", null, null, 3000), line("Vastuupalkkio", null, null, 120), line("Tiimipalkkio", null, null, 40 + 37 * index), line("Kielilisä", null, null, 45)]));
  const of = (names, records = slips) => Object.fromEntries([...premiumRoles(records, names).values()].map(({ label, role, why }) => [label, role + "/" + why]));
  assert.deepEqual(of({}), { Vastuupalkkio: "base/steady", Tiimipalkkio: "ask/unclear", "Kielilisä": "ask/unclear" });
  assert.equal(split(slips[0], slips).regular, 3120);
  assert.equal(split(slips[0], slips).parts.open, 85);
  const names = safeRowNames({ tiimipalkkio: BASE_PREMIUM, vastuupalkkio: "incentive", "kielilisä": "shift" });
  const told = nameRows(slips, names);
  assert.deepEqual(of(names, told), { Vastuupalkkio: "bonus/user", Tiimipalkkio: "base/user" });
  assert.equal(splitPay(told[1], premiumRoles(told, names)).regular, 3077);
});

test("kuukausi jaetaan työpäivien mukaan ja vajaa kuukausi merkitään", () => {
  const item = (start, end, amount) => split(record([line("Tuntipalkka", 80, amount / 80, amount)], { payPeriodStart: start, payPeriodEnd: end }));
  const months = basePayMonths([item("2026-02-02", "2026-02-15", 1600), item("2026-02-16", "2026-03-01", 1600), item("2026-03-23", "2026-04-05", 2000)], 2026);
  assert.deepEqual(months.slice(0, 4).map(({ regular, days, complete }) => [regular, days, complete]), [[0, 0, false], [3200, 20, true], [1400, 7, false], [600, 3, false]]);
});

test("vuosikertymä paljastaa puuttuvan laskelman sentilleen", () => {
  const item = (payDate, grossPay, ytdTaxableIncome) => ({ values: { payDate, grossPay, ytdTaxableIncome } });
  assert.deepEqual(payGaps([item("2026-01-09", 1000.1, 1000.1), item("2026-01-23", 2000.2, 3000.3)]), []);
  assert.deepEqual(payGaps([item("2026-01-23", 2000, 3000), item("2026-02-06", 1000, null), item("2026-02-20", 1000, 5500.55), item("2026-03-06", 1000, 6000)]), [
    { after: null, before: "2026-01-23", amount: 1000 }, { after: "2026-02-06", before: "2026-02-20", amount: 500.55 }, { after: "2026-02-20", before: "2026-03-06", amount: -500.55 }]);
});

test("raportti kertoo palkkatason muutoksen ja aukot", () => {
  const slip = (payDate, rate, ytdTaxableIncome, more = {}) => record([line("Urakkatyö", 80, rate, 80 * rate), line("Koneenkäyttöpalkkio", 80, 3, 240)], { payDate, ytdTaxableIncome }, more);
  const report = basePayReport([slip("2026-03-06", 21, 5440), slip("2026-01-23", 20, 1840), slip("2026-02-06", 20.5, 3520, { parser: { rowGap: 4, netGap: 0 } }), slip("2025-12-23", 19, 40000)], 2026);
  assert.deepEqual(payLevel(report.splits), { value: 24, unit: "€/h", since: "2026-01-23", change: 1 });
  assert.match(gapTexts(report)[0], /^Palkkapäivä 6\.2\.2026: vuosikertymä on 200,00.€ pienempi/);
  assert.match(gapTexts(report).join(" "), /rivit eivät täsmää bruttopalkkaan/);
});

test("testiaineiston jokaisen palkan osat antavat bruton", () => {
  const labels = { month: "Kuukausipalkka", hours: "Tuntipalkka", ot50: "Ylityö 50 %", ot100: "Ylityö 100 %", evening: "Iltalisä", sunday: "Sunnuntaityö", holidayPay: "Lomapalkka", holidayBonus: "Lomaraha", bonus: "Tulospalkkio",
    correction: "Palkan oikaisu", odd: "Kielilisä", phone: "Puhelinetu", car: "Autoetu" };
  for (const [name, scenario] of Object.entries(scenarios)) {
    const slip = calculate(scenario);
    const lines = corpusRows(slip).filter(row => row.key in labels).map(row => line(labels[row.key], row.quantity, row.quantity ? row.amount / row.quantity : null, row.amount));
    const result = split(record(lines, { grossPay: slip.taxable / 100 }));
    assert.equal(result.problem, null, name);
    const { overtimeBase, ...parts } = result.parts;
    assert.ok(Math.abs(Object.values(parts).reduce((a, b) => a + b, 0) - slip.taxable / 100) < 0.005, name);
    // In the ledger an overtime row always holds the whole pay.
    assert.equal(result.regular, slip.pay.filter(item => ["month", "hours"].includes(item.key)).reduce((total, item) => total + item.amount, 0) / 100, name);
  }
});

test("INFO-rivi ei korvaa saman suuruista palkkariviä", async () => {
  const pdf = await getDocument({ data: new Uint8Array(await codedSlip({ pay: [["60000 Arkipyhäkorvaus 8,00 25,00", 200], ["65262 INFO Työajanlyhennysvapaa (palkaton) 8,00 25,00", 200, false]],
    after: [["99050 TAS-lisä 6,3% info 6,30 64,00 25,00", 100.8, false]] }).pdf()), verbosity: 0 }).promise;
  const layout = await readDocument(pdf, OPS);
  const parsed = parsePayslip(layout.text, { layout });
  assert.deepEqual([parsed.rowGap, parsed.netGap], [0, 0]);
  const labels = parsed.payLines.map(row => row.label);
  assert.ok(labels.includes("Arkipyhäkorvaus"));
  assert.ok(!labels.some(label => /info/i.test(label)), labels.join());
});

test("saman PDF:n uusi luku vaihtaa rivit, kun vain uudet selittävät palkan", () => {
  const rows = [line("Tuntipalkka", 80, 20, 1600), line("Eläkemaksu", null, null, -100)];
  const old = { ...record([...rows, line("INFO vapaa", 8, 25, 200)], { grossPay: 1600, netPay: 1500 }), sourceHash: "h", fieldMeta: {}, parser: { version: "0.6.0", rowGap: 0, netGap: -200 } };
  assert.ok(mayMissRows(old));
  const next = { ...old, payLines: rows, parser: { version: "0.6.1", rowGap: 0, netGap: 0 } };
  assert.deepEqual(fillFromSamePdf(old, next).payLines, rows);
  // Fewer rows that explain nothing never replace the saved ones.
  assert.equal(fillFromSamePdf(old, { ...next, parser: { version: "0.6.1", rowGap: 5, netGap: 0 } }).payLines.length, 3);
});

test("yhteenvedon Lomarahat-rivi ei tuplaa jo tallennettua lomarahaa", () => {
  const rows = [line("Tuntipalkka", 80, 20, 1600), line("Lomaraha", null, null, 1200), line("Eläkemaksu", null, null, -200), { code: null, ...line("Lomarahat", null, null, 1200) }];
  const saved = record(rows, { grossPay: 2800, netPay: 2600 }, { parser: { version: "0.6.1", rowGap: 0, netGap: -1200 } });
  const [shown] = nameRows([saved]);
  assert.deepEqual(shown.payLines.map(row => row.label), ["Tuntipalkka", "Lomaraha", "Eläkemaksu"]);
  assert.equal(shown.parser.netGap, 0);
  assert.equal(saved.payLines.length, 4);
  // Pay below the deductions stays when the rows above do not give the gross pay.
  const apart = record([rows[0], rows[2], rows[3]], { grossPay: 2800 });
  assert.equal(nameRows([apart])[0].payLines.length, 3);
});

test("tallennettu sivun 2 tieto ei ole rahaa, mutta aidosti puuttuvaa riviä ei peitetä", () => {
  const pay = [line("Urakkatyö", 80, 20, 1600), line("Ennakonpidätys", null, null, -400), line("Sairauskassa", null, null, -20)];
  const facts = [line("Loma-ansio", null, null, 53000), line("TKO", null, null, 16.6), line("Lomat pid", null, null, 24)];
  const saved = (rows, gross, net, rowGap, netGap) => record(rows, { grossPay: gross, netPay: net }, { parser: { version: "0.6.1", rowGap, netGap } });
  const [healed] = nameRows([saved([...pay, ...facts], 1600, 1180, 0, -53040.6)]);
  assert.deepEqual(healed.payLines.map(row => row.label), pay.map(row => row.label));
  assert.equal(rowsExplainPay(healed), true);
  // An addition paid after the deductions is needed for the paid amount, so it stays.
  const [added] = nameRows([saved([...pay, line("Työvaatekorvaus", null, null, 30), ...facts], 1600, 1210, 0, -53040.6)]);
  assert.deepEqual(added.payLines.map(row => row.label), [...pay.map(row => row.label), "Työvaatekorvaus"]);
  const [short] = nameRows([saved([...pay, ...facts], 2000, 1580, 400, -52640.6)]);
  assert.equal(short.payLines.length, 6);
  assert.equal(mayMissRows(short), true);
  assert.equal(mayMissRows(healed), false);
});
