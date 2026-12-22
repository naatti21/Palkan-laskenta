import { test } from "node:test";
import assert from "node:assert/strict";
import { homeView, nextPayday } from "../pre-retail/home-model.mjs";
import { payrollCsv } from "../pre-retail/csv.mjs";
import { DEMO_SOURCE, demoRecords } from "../pre-retail/demo-data.mjs";
import { projectPayroll } from "../model.js";
import { forecastTaxCardLimit } from "../taxcard-forecast.js";

const now = new Date(2026, 11, 22, 12);
const pay = (payDate, grossPay, netPay, incomeSourceId = "tyo", extra = {}) => ({
  id: [payDate, incomeSourceId, netPay].join("|"), recordSchemaVersion: 3, incomeSourceId,
  taxYear: Number(payDate.slice(0, 4)), payLines: [], ...extra,
  values: {payDate, payPeriodStart: payDate, payPeriodEnd: payDate, grossPay, netPay, ...extra.values}
});
const dates = list => list.map(date => pay(date, 1000, 700));

test("year sums stay exact in cents for small, medium and large pay", () => {
  const view = homeView([pay("2026-01-15", 0.3, 0.1), pay("2026-02-15", 3000.2, 2100.2), pay("2026-03-15", 120000.07, 65000.03)], 2026, now);
  assert.equal(view.net, 6710033);
  assert.equal(view.gross, 12300057);
  assert.equal(view.months[1].net, 210020);
  assert.equal(view.monthlyAverage, Math.round(6710033 / 3));
  assert.equal(view.best.month, 3);
});

test("a missing amount is never replaced by a guess", () => {
  const view = homeView([pay("2026-01-15", 3000, 2100), pay("2026-02-15", 3000, null)], 2026, now);
  assert.equal(view.net, null);
  assert.equal(view.kept, null);
  assert.equal(view.monthlyAverage, null);
  assert.equal(view.best, null);
  assert.equal(view.latest.net, null);
  assert.equal(view.latest.change, null);
  assert.equal(homeView([], 2026, now).latest, null);
});

test("future and superseded payslips are not counted", () => {
  const view = homeView([
    pay("2026-11-15", 3000, 2000, "tyo", {id: "old", resolution: "superseded"}),
    pay("2026-11-15", 3000, 2100, "tyo", {id: "new", supersedes: ["old"]}),
    pay("2026-12-31", 3000, 2150)
  ], 2026, now);
  assert.equal(view.net, 210000);
  assert.equal(view.latest.date, "2026-11-15");
});

test("conflicting payslips stay out of the sums and block comparisons", () => {
  const view = homeView([
    pay("2025-01-15", 3000, 2000), pay("2026-01-15", 3000, 2100),
    pay("2026-02-15", 3000, 2000, "tyo", {id: "a"}), pay("2026-02-15", 3100, 2050, "tyo", {id: "b"})
  ], 2026, now);
  assert.equal(view.unresolved, 2);
  assert.equal(view.net, 210000);
  assert.equal(view.versusLastYear, null);
  assert.equal(view.next, null);
});

test("latest pay is compared only with the same employer's previous pay", () => {
  const rows = [pay("2026-11-15", 3000, 2100), pay("2026-12-01", 500, 400, "keikka"), pay("2026-12-15", 3100, 2150.5)];
  assert.equal(homeView(rows, 2026, now).latest.change, 5050);
  assert.equal(homeView([pay("2026-09-01", 3000, 2100), rows[2]], 2026, now).latest.change, null, "gap too long");
  const sameDay = homeView([...rows, pay("2026-12-15", 500, 400, "keikka")], 2026, now).latest;
  assert.equal(sameDay.payments, 2);
  assert.equal(sameDay.net, 255050);
  assert.equal(sameDay.change, null);
});

test("last year is compared over the same period and only with the same months", () => {
  const rows = [pay("2025-11-15", 3000, 2000), pay("2025-12-15", 3000, 2000), pay("2025-12-29", 900, 700),
    pay("2026-11-15", 3000, 2100), pay("2026-12-15", 3000, 2100)];
  assert.deepEqual(homeView(rows, 2026, now).versusLastYear, {difference: 20000, partial: true});
  assert.equal(homeView(rows.slice(1), 2026, now).versusLastYear, null);
});

test("next payday needs a steady rhythm and never lies in the past", () => {
  const today = "2026-12-22";
  const twoWeeks = nextPayday(dates(["2026-11-06", "2026-11-20", "2026-12-04", "2026-12-18"]), today);
  assert.equal(twoWeeks.date, "2027-01-01");
  assert.equal(twoWeeks.daysLeft, 10);
  assert.equal(nextPayday(dates(["2026-09-15", "2026-10-15", "2026-11-13", "2026-12-15"]), today).date, "2027-01-15");
  assert.equal(nextPayday(dates(["2025-10-31", "2025-11-30", "2025-12-31", "2026-01-31"]), "2026-02-01").date, "2026-02-28");
  assert.equal(nextPayday(dates(["2026-11-20", "2026-12-04", "2026-12-18"]), today), null, "too few");
  assert.equal(nextPayday(dates(["2026-09-01", "2026-10-20", "2026-11-02", "2026-12-18"]), today), null, "irregular");
  assert.equal(nextPayday(dates(["2026-10-02", "2026-10-16", "2026-10-30", "2026-11-13"]), today), null, "overdue");
});

test("CSV uses Finnish separators and cannot start a formula", () => {
  const csv = payrollCsv([
    pay("2026-02-15", 3000.5, 2100.05, "b", {values: {overtimeHours: 7.5}}),
    pay("2026-01-15", 1000, null, "a")
  ], id => id === "a" ? '=HYPERLINK("x");1' : "Päätyö");
  assert.equal(csv[0], "\ufeff");
  const lines = csv.slice(1).trimEnd().split("\r\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith('2026-01-15;2026-01-15;2026-01-15;"\'=HYPERLINK(""x"");1";1000,00;;'));
  assert.equal(lines[2], "2026-02-15;2026-02-15;2026-02-15;Päätyö;3000,50;2100,05;;7,5;Laskennassa");
});

test("example data is consistent on any day", () => {
  for (const day of [now, new Date(2027, 0, 1, 12), new Date(2028, 1, 29, 12), new Date(2027, 6, 4, 12)]) {
    const rows = demoRecords(day);
    assert.ok(rows.length >= 26);
    const {active, unresolved} = projectPayroll(rows);
    assert.equal(unresolved.length, 0);
    assert.equal(active.length, rows.length);
    assert.ok(rows.every(row => row.incomeSourceId === DEMO_SOURCE.id && row.values.netPay > 0 && row.values.netPay < row.values.grossPay));
    const view = homeView(rows, day.getFullYear(), day);
    assert.ok(view.next, "steady two-week rhythm");
    assert.ok(view.latest.net > 0);
  }
  assert.equal(forecastTaxCardLimit(demoRecords(now), 2026, now).valid, true);
});
