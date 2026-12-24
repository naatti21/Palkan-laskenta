import test from "node:test";
import assert from "node:assert/strict";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PARSER_VERSION, parsePayslip, payLineCategory } from "../parser.js";
import { readDocument } from "../pdf-reader.js";
import { verifyPayslip } from "../payslip-verify.js";
import { bankMoves, mayMissRows, payRowGroups } from "../pay-rows.js";
import { fillFromSamePdf, makeBackup, makeRecordFromParsed, parseBackupBankSnapshots } from "../model.js";
import { balanceAt, mergeBankAnchors, normalizeBankAnchor, parseBalanceMinutes, reconcile, updateBankAnchor } from "../bank-ledger.js";
import { codedSlip } from "./payslip-corpus/coded.mjs";

// Every amount and row is invented.
async function read(options) {
  const pdf = await getDocument({ data: new Uint8Array(await codedSlip(options).pdf()), verbosity: 0 }).promise;
  const layout = await readDocument(pdf, OPS);
  return verifyPayslip(parsePayslip(layout.text, { layout }), layout);
}
const HASH = "a".repeat(64);

test("yksi laskematon rivi ei kadota pankkitunteja, lomarahaa eikä vähennyksiä", async () => {
  const parsed = await read({ pay: [
    ["20511 Työaikapankista käyttö 3,85 19,44", 74.84],
    ["55301 Lomaraha 50,00 2 400,00", 1200],
    ["40000 Tulospalkkio 160,00 1,37", 250]
  ] });
  assert.equal(parsed.fields.worktimeBankUseHours.value, 3.85);
  assert.equal(parsed.fields.worktimeBankAddHours.value, -5);
  assert.equal(parsed.fields.sundayHours.value, 10);
  const amount = code => parsed.payLines.find(line => line.code === code)?.amount;
  assert.equal(amount("55301"), 1200);
  assert.equal(amount("40000"), 250);
  assert.ok(amount("90010") < 0);
  // The odd row keeps its amount but does not claim a number of hours.
  assert.equal(parsed.payLines.find(line => line.code === "40000").quantity, null);
});

test("vain oman rivinsä tunnit jäävät pois", async () => {
  const parsed = await read({ pay: [["20511 Työaikapankista käyttö 3,85 19,44", 99]] });
  assert.equal(parsed.fields.worktimeBankUseHours.value, null);
  assert.equal(parsed.fields.worktimeBankAddHours.value, -5);
});

test("saman lajin rivit lasketaan yhteen ja yksikkö luetaan", async () => {
  const parsed = await read({ pay: [["20512 Työaikapankin lisäys -2,00 20,00", -40], ["20511 Työaikapankista käyttö 3,00 h 20,00", 60]] });
  assert.equal(parsed.fields.worktimeBankAddHours.value, -7);
  assert.equal(parsed.fields.worktimeBankUseHours.value, 3);
  assert.deepEqual(parsed.payLines.filter(line => line.code === "20511").map(({ label, unitType }) => [label, unitType]), [["Työaikapankista käyttö", "h"]]);
});

test("loma-, sairaus- ja arkipyhärivit saavat oman lajinsa", () => {
  const expected = {
    Lomaraha: "holiday_bonus", Lomaltapaluuraha: "holiday_bonus", Lomapalkka: "holiday_pay", "Vuosiloma lomapäivät": "holiday_pay",
    Lomakorvaus: "holiday_compensation", "Arkipyhäkorvaus KTA": "public_holiday", "Sairausajan palkka": "sick_pay",
    Sairausvakuutusmaksu: "sickness_fund", "Sairausvakuutuksen päivärahamaksu": "sickness_fund", Sairauskassa: "sickness_fund",
    "Kokopäiväraha kotimaa": "expense_allowance", Vuorolisä: "shift", Puhelinetu: "benefit"
  };
  for (const [label, category] of Object.entries(expected)) assert.equal(payLineCategory(label), category, label);
});

const slip = (id, start, end, lines, values = {}, more = {}) => ({ id, kind: "payslip", values: { payPeriodStart: start, payPeriodEnd: end, ...values }, payLines: lines, ...more });
const add = hours => ({ code: "20512", label: "Työaikapankin lisäys", quantity: -hours, unitPrice: 20, amount: -20 * hours });
const use = hours => ({ code: "20511", label: "Työaikapankista käyttö", quantity: hours, unitPrice: 20, amount: 20 * hours });

test("tallennetun laskelman pankkitunnit luetaan riveistä, ja oma korjaus voittaa", () => {
  const [saved, corrected, reversed] = bankMoves([
    slip("a", null, null, [add(5), use(2)], { worktimeBankAddHours: null, worktimeBankUseHours: null }),
    slip("b", null, null, [use(2)], { worktimeBankUseHours: 3 }, { corrections: { worktimeBankUseHours: { userValue: 3 } } }),
    slip("c", null, null, [add(-1)])
  ]);
  assert.deepEqual([saved.add, saved.addAmount, saved.use], [5, 100, 2]);
  assert.equal(corrected.use, 3);
  assert.equal(reversed.add, -1);
  // Another payroll system prints an addition as a positive number.
  assert.equal(bankMoves([slip("d", null, null, [add(-4)])])[0].add, 4);
});

test("erittely ryhmittää kaikki rivit eikä väitä prosenttia tunneiksi", () => {
  const groups = payRowGroups([slip("a", null, null, [
    { code: "55301", label: "Lomaraha", category: "unknown", quantity: 50, unitPrice: 2400, amount: 1200 },
    { code: "20110", label: "Sunnuntaityö", quantity: 8, unitPrice: 20, amount: 160 },
    { code: "77777", label: "Tuntematon", quantity: null, amount: 12 }
  ])]);
  assert.deepEqual(groups.map(({ id, amount, hours }) => [id, amount, hours]), [["sunday", 160, 8], ["holidayBonus", 1200, null], ["other", 12, null]]);
});

test("sama PDF uudella lukijalla täydentää rivit muttei muuta tallennettua", () => {
  const parsed = rows => ({ parserVersion: PARSER_VERSION, payLines: rows, fields: { grossPay: { value: 999 }, worktimeBankUseHours: { value: 2, confidence: 0.9, source: "rivi" }, sundayHours: { value: 7 } } });
  const old = { ...makeRecordFromParsed(parsed([use(2)]), HASH), corrections: { sundayHours: { parserValue: 7, userValue: null } } };
  old.values = { ...old.values, grossPay: 1000, worktimeBankUseHours: null, sundayHours: null };
  old.parser = { ...old.parser, version: "0.5.0" };
  assert.ok(mayMissRows(old));
  const filled = fillFromSamePdf(old, makeRecordFromParsed(parsed([use(2), { code: "55301", label: "Lomaraha", amount: 1200 }]), HASH));
  assert.equal(filled.id, old.id);
  assert.equal(filled.values.grossPay, 1000);
  assert.equal(filled.values.worktimeBankUseHours, 2);
  assert.equal(filled.values.sundayHours, null);
  assert.equal(filled.payLines.length, 2);
  assert.equal(mayMissRows(filled), false);
  assert.equal(fillFromSamePdf(filled, makeRecordFromParsed(parsed([]), HASH)), null);
  assert.equal(fillFromSamePdf(old, makeRecordFromParsed(parsed([]), "b".repeat(64))), null);
});

const at = "2026-05-01T10:00:00.000Z";
const anchor = (id, asOfDate, balance, corrections = []) => normalizeBankAnchor({ id, asOfDate, balanceMinutes: parseBalanceMinutes(balance), source: "time-system", note: "", recordedAt: at, corrections });
const move = (start, end, added = null, used = null) => ({ start, end, add: added, use: used, unknown: 0 });

test("saldo lasketaan päivälle ja ero vahvistettuun näytetään minuutilleen", () => {
  const first = anchor("bank-1", "2026-03-31", "10:00"), second = anchor("bank-2", "2026-04-28", "13:45");
  const moves = [move("2026-04-15", "2026-04-28", null, 1.5), move("2026-04-01", "2026-04-14", 5.25)];
  const result = balanceAt([first], moves, "2026-04-28");
  assert.deepEqual([result.expected, result.added, result.used, result.payslips, result.gaps, result.partial], [825, 315, 90, 2, [], []]);
  assert.equal(reconcile([first, second], moves, second).difference, 0);
  assert.equal(reconcile([first, anchor("bank-3", "2026-04-28", "13:00")], moves, anchor("bank-3", "2026-04-28", "13:00")).difference, -45);
  assert.equal(reconcile([first, second], moves, first), null);
  assert.equal(balanceAt([first], moves, "2026-03-30"), null);
});

test("kesken oleva palkkakausi ja puuttuva laskelma kerrotaan eikä arvata", () => {
  const first = anchor("bank-1", "2026-03-31", "10:00");
  const result = balanceAt([first], [move("2026-04-01", "2026-04-14", 5), move("2026-04-29", "2026-05-12", 2)], "2026-05-05");
  assert.equal(result.expected, 900);
  assert.deepEqual(result.partial.map(item => item.start), ["2026-04-29"]);
  assert.deepEqual(result.gaps, [{ start: "2026-04-15", end: "2026-04-28" }]);
});

test("saldot kulkevat varmuuskopiossa ja uudempi korjaus voittaa", () => {
  const first = anchor("bank-1", "2026-03-31", "10:00");
  const corrected = updateBankAnchor([first], "bank-1", { ...first, balanceMinutes: 660 }, at);
  assert.deepEqual(parseBackupBankSnapshots(JSON.parse(JSON.stringify(makeBackup([], { bankSnapshots: corrected })))), corrected);
  assert.equal(mergeBankAnchors([first], corrected)[0].balanceMinutes, 660);
  assert.equal(mergeBankAnchors(corrected, [first])[0].balanceMinutes, 660);
  assert.deepEqual(parseBackupBankSnapshots({}), []);
  assert.throws(() => parseBackupBankSnapshots({ bankSnapshots: [{ id: "x" }] }));
});
