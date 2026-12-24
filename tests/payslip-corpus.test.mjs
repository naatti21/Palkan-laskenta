import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parsePayslip } from "../parser.js";
import { readDocument } from "../pdf-reader.js";
import { proveAmounts } from "../payslip-proof.js";
import { verifyPayslip } from "../payslip-verify.js";
import { cases } from "./payslip-corpus/cases.mjs";
import { codedSlip } from "./payslip-corpus/coded.mjs";
import { toCsv } from "./payslip-corpus/expected.mjs";

const folder = new URL("./payslip-corpus/", import.meta.url);
const row = (kind, value) => ({ kind, value });

// The browser test tests/pre-retail/pdf-corpus.spec.mjs reads every file through
// the real import. Here the right answers are kept from changing unnoticed.
test("Oikeiden arvojen taulukko vastaa testiaineistoa", async () => {
  assert.equal(toCsv(cases), await readFile(new URL("expected.csv", folder), "utf8"));
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length);
});

test("Oikeissa arvoissa brutto on maksettavaa suurempi ja kertymä vähintään brutto", () => {
  for (const { id, truth, group, origin } of cases) {
    // The public models are copied as they are, also when their sums are odd.
    if (!truth || group === "riski" || origin !== "oma") continue;
    assert.ok(truth.grossPay > 0 && truth.netPay >= 0, id);
    if (truth.ytdTaxableIncome != null) assert.ok(truth.ytdTaxableIncome >= truth.grossPay, id);
    if (truth.payPeriodStart) assert.ok(truth.payPeriodStart <= truth.payPeriodEnd && truth.payDate >= truth.payPeriodStart || truth.payDate == null, id);
  }
});

test("Kiertynyt sivu luetaan samoin kuin suora", async () => {
  const expected = JSON.parse(await readFile(new URL("package/expected.json", folder), "utf8")).find(item => item.id === "34");
  const pdf = await getDocument({ data: new Uint8Array(await readFile(new URL(`package/${expected.file}`, folder))), verbosity: 0 }).promise;
  const layout = await readDocument(pdf, OPS);
  const { fields } = verifyPayslip(parsePayslip(layout.text, { layout }), layout);
  assert.equal(fields.grossPay.value, expected.truth.grossPay);
  assert.equal(fields.netPay.value, expected.truth.netPay);
});

test("Summatarkistus hyväksyy vain sentilleen täsmäävän laskelman", () => {
  const rows = [row("unknown", 3000), row("gross", 3000), row("withholding", -600), row("pension", -219), row("unemployment", -27)];
  assert.deepEqual(proveAmounts(rows, 3000, 2154), { withholding: 600 });
  assert.ok(proveAmounts(rows, 3000, 2154.01).reason);
  assert.ok(proveAmounts(rows, 3000.01, 2154).reason);
  // An unknown deduction has to explain the difference, and nothing may be left over.
  assert.deepEqual(proveAmounts([...rows, row("unknown", -54)], 3000, 2100), { withholding: 600 });
  assert.ok(proveAmounts([...rows, row("unknown", -54)], 3000, 2154).reason);
  assert.ok(proveAmounts([row("unknown", 2900), ...rows.slice(1)], 3000, 2154).reason);
});

test("Summatarkistus erottaa edun, rahapalkan ja verottoman korvauksen", () => {
  const rows = [row("cash", 3000), row("benefit", 20), row("taxable", 3020), row("withholding", -604), row("pension", -220), row("allowance", 55)];
  assert.deepEqual(proveAmounts(rows, 3020, 2231), { withholding: 604 });
  // Cash pay offered as the taxable gross.
  assert.ok(proveAmounts(rows, 3000, 2231).reason);
  // The benefit counted as money paid out.
  assert.ok(proveAmounts(rows, 3020, 2251).reason);
});

test("Kaksi samaa pidätystä, toistuva yhteenveto ja palautus erotetaan toisistaan", () => {
  const base = [row("gross", 3000), row("pension", -200)];
  assert.deepEqual(proveAmounts([...base, row("withholding", -300), row("withholding", -300)], 3000, 2200), { withholding: 600 });
  assert.deepEqual(proveAmounts([...base, row("withholding", -300), row("withholding", 300)], 3000, 2500), { withholding: 300 });
  assert.deepEqual(proveAmounts([...base, row("withholding", -600), row("withholding", 50)], 3000, 2250), { withholding: 550 });
  assert.deepEqual(proveAmounts([...base, row("withholding", -300), row("withholding", -300), row("withholding", -600)], 3000, 2200), { withholding: 600 });
});

test("Samansuuruinen vieras rivi ei katoa toistona", () => {
  const rows = [row("gross", 3000), row("withholding", -600), row("pension", -200)];
  const named = (kind, value, label, total = false) => ({ kind, value, label, total });
  assert.ok(proveAmounts([...rows, named("unknown", -200, "lainalyhennys")], 3000, 2200).reason);
  assert.deepEqual(proveAmounts([...rows, named("unknown", -200, "lainalyhennys")], 3000, 2000), { withholding: 600 });
  assert.ok(proveAmounts([...rows, named("unknown", -800, "perintä")], 3000, 2200).reason);
  assert.ok(proveAmounts([...rows, named("unknown", 2200, "lainan jäännös")], 3000, 2200).reason);
  assert.deepEqual(proveAmounts([...rows, named("unknown", 2200, "tilille")], 3000, 2200), { withholding: 600 });
  // Two different deductions of the same size are two deductions.
  const two = [...rows, named("other", -100, "lounasvähennys"), named("other", -100, "ulosotto")];
  assert.ok(proveAmounts(two, 3000, 2100).reason);
  assert.deepEqual(proveAmounts(two, 3000, 2000), { withholding: 600 });
  const repeated = [...rows, named("other", -100, "ulosotto"), named("other", -100, "ulosotto")];
  assert.deepEqual(proveAmounts(repeated, 3000, 2100), { withholding: 600 });
});

test("Palkkarivi, joka näyttää tiedolta, selittyy vain sentilleen", () => {
  const named = (kind, value, label) => ({ kind, value, label });
  const slip = (pay, top = "taxable") => [...pay, named(top, 3000, "ennakonpidätyksen alainen tulo"), row("withholding", -600), row("pension", -200)];
  const month = named("unknown", 2800, "palkkiotyö");
  const mixed = [month, named("info", 200, "arkipyhäkorvaus kta"), named("unknown", 80, "säännöllinen työaika"), named("info", 25.07, "kta")];
  const move = rows => [...rows.filter(item => item.kind === "taxable"), ...rows.filter(item => item.kind !== "taxable")];
  assert.deepEqual(proveAmounts(slip(mixed), 3000, 2200), { withholding: 600 });
  assert.ok(proveAmounts(slip([named("unknown", 2800.01, "palkkiotyö"), ...mixed.slice(1)]), 3000, 2200).reason);
  // "Bruttopalkka" can also be money without benefits, so the rows are still asked.
  assert.ok(proveAmounts(slip(mixed, "gross"), 3000, 2200).reason);
  // Where the total is printed does not matter, a row after the deductions does.
  assert.deepEqual(proveAmounts(move(slip(mixed)), 3000, 2200), { withholding: 600 });
  assert.ok(proveAmounts([...slip(mixed), named("unknown", 12, "vieras")], 3000, 2200).reason);
});

test("Vahvistettu rivi hyväksytään nimellä, mutta summien pitää yhä täsmätä", () => {
  const named = (value, label) => ({ kind: "unknown", value, label });
  const rows = [named(3000, "kuukausipalkka"), row("taxable", 3000), row("withholding", -600), row("pension", -200), named(12, "vieras")];
  const asked = proveAmounts(rows, 3000, 2200);
  assert.deepEqual(asked.openRows.map(item => item.label), ["vieras"]);
  assert.deepEqual(proveAmounts(rows, 3000, 2200, new Set(["vieras"])), { withholding: 600 });
  assert.ok(proveAmounts(rows, 3000, 2200, new Set(["muu"])).reason);
  const wrong = proveAmounts(rows, 3000, 2200.01, new Set(["vieras"]));
  assert.ok(wrong.reason);
  assert.equal(wrong.openRows, undefined);
});

test("Vähennys, jonka nimi näyttää tiedolta, kysytään kerran nimellä", () => {
  const named = (kind, value, label) => ({ kind, value, label });
  const rows = [named("unknown", 3000, "palkkiotyö"), row("taxable", 3000), row("withholding", -600), row("pension", -200)];
  const slip = [...rows, named("info", -26.4, "sairausvakuutusmaksu"), named("info", 40, "lomasaldo")];
  assert.deepEqual(proveAmounts(slip, 3000, 2173.6).openRows.map(item => item.label), ["sairausvakuutusmaksu"]);
  assert.deepEqual(proveAmounts(slip, 3000, 2173.6, new Set(["sairausvakuutusmaksu"])), { withholding: 600 });
  // One cent off is still not explained, also with a confirmed name.
  assert.ok(proveAmounts(slip, 3000, 2173.61, new Set(["sairausvakuutusmaksu"])).calculation);
  // A deduction and an information row, both with a strange name.
  const two = [...rows, named("unknown", -10, "kerho"), named("unknown", 35.5, "lomatunnit")];
  assert.deepEqual(proveAmounts(two, 3000, 2190).openRows.map(item => item.label), ["kerho", "lomatunnit"]);
  assert.deepEqual(proveAmounts(two, 3000, 2190, new Set(["kerho", "lomatunnit"])), { withholding: 600 });
});

test("Selittämätön ero kerrotaan vähennyksineen", () => {
  const rows = [row("taxable", 3000), row("withholding", -600), row("pension", -200)];
  const { calculation } = proveAmounts(rows, 3000, 2150);
  assert.equal(calculation.gap, 50);
  assert.deepEqual(calculation.deductions, [{ kind: "withholding", amount: 600 }, { kind: "pension", amount: 200 }]);
});

test("Vahvistettu lukutapa hyväksyy vain selvästi nimetyt summat", async () => {
  const read = async (options, confirmed) => {
    const pdf = await getDocument({ data: new Uint8Array(codedSlip(options).pdf()), verbosity: 0 }).promise;
    const layout = await readDocument(pdf, OPS);
    return verifyPayslip(parsePayslip(layout.text, { layout }), layout, new Set(), confirmed);
  };
  const first = await read({ hidden: 4321 }, false);
  assert.equal(first.verification.ok, false);
  assert.equal(first.verification.rememberReading, true);
  assert.equal(first.verification.calculation.gap, 43.21);
  const next = await read({ hidden: 4321 }, true);
  assert.equal(next.verification.ok, true);
  const { truth } = codedSlip({ hidden: 4321 });
  for (const key of ["grossPay", "netPay", "ytdTaxableIncome", "withholdingPeriod"]) assert.equal(next.fields[key].value, truth[key], key);
  // Too much is missing, more is paid than earned, or the year's total is odd.
  assert.equal((await read({ hidden: 30000 }, true)).verification.ok, false);
  assert.equal((await read({ hidden: -60000 }, true)).verification.ok, false);
  assert.equal((await read({ hidden: 4321, year: 1000 }, true)).verification.ok, false);
  // Sums that fit need no confirmation and are not marked.
  assert.equal((await read({}, true)).verification.trusted, false);
});
