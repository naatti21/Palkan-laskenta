import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { projectPayroll } from "../model.js";
import * as payRowTools from "../pay-rows.js";
import { prefillFromHistory, weekendEvidence } from "../pre-retail/prefill.mjs";

// Run the planner's embedded pure models like tests/year-planner-universal.test.mjs.
const html = readFileSync(new URL("../experiments/year-planner/index.html", import.meta.url), "utf8");
const context = {payrollProjection: projectPayroll, payRowTools};
vm.runInNewContext(html.match(/<script id="planner-history-core">([\s\S]*?)<\/script>/)[1], context);
vm.runInNewContext(html.match(/<script id="planner-core">([\s\S]*?)<\/script>/)[1], context);
const suggest = context.PalkkaPlannerHistory.historySuggestions;
const estimate = context.PalkkaPlannerCore.weekendPaylineEstimate;

// Synthetic payslips only.
const slip = (month, values = {}, lines = []) => ({
  incomeSourceId: "job", kind: "payslip",
  values: {payDate: `2026-${String(month).padStart(2, "0")}-15`, payPeriodStart: `2026-${String(month).padStart(2, "0")}-01`,
    payPeriodEnd: `2026-${String(month).padStart(2, "0")}-14`, grossPay: 3000, netPay: 2100, ...values},
  payLines: lines
});
const hourlyLines = [{code: "13001", label: "Palkkiotyö", quantity: 80, amount: 1600}];
const backup = records => ({app: "Palkka PWA", backupSchemaVersion: 4, recordSchemaVersion: 3,
  incomeSources: [{id: "job", name: "Työ"}], records});

test("history summary reports the newest payslip's full tax card", () => {
  const r = suggest(backup([
    slip(1, {taxRate: 22, additionalRate: 44, taxLimit: 44000}),
    slip(6, {taxRate: 25.5, additionalRate: 45, taxLimit: 52000}),
    slip(9, {taxRate: 26})  // no income limit: not a full card
  ]));
  assert.deepEqual({...r.taxCard}, {payDate: "2026-06-15", rate: 25.5, additional: 45, limit: 52000});
});

test("no tax card without a rate and a positive income limit", () => {
  assert.equal(suggest(backup([slip(3, {taxRate: 20, taxLimit: 0}), slip(4, {taxLimit: 40000})])).taxCard, null);
  assert.equal(suggest(backup([slip(3, {taxRate: 120, taxLimit: 40000})])).taxCard, null);
});

test("prefill fills tax card A with a dated note; missing additional rate is left alone", () => {
  const [card] = prefillFromHistory({taxCard: {payDate: "2026-11-20", rate: 25.5, additional: null, limit: 48000}});
  assert.deepEqual(card.fields, {limitA: 48000, rateA: 25.5});
  assert.deepEqual(card.ids, ["limitA", "rateA", "extraA"]);
  assert.match(card.note, /verokortti A palkkalaskelmasta 20\.11\.2026 \(25,5 %, tuloraja 48\s000 €\)/);
});

test("weekend gross is estimated only with hourly + KTA evidence from one source", () => {
  const lines = [...hourlyLines];
  const r = suggest(backup([1, 2, 3].map(m => slip(m, {kta: 24}, lines))));
  assert.ok(weekendEvidence(r));
  const groups = prefillFromHistory(r, estimate);
  const weekend = groups.find(g => g.ids[0] === "weekendGross");
  const expected = Math.round(estimate(8, 8, 20, 24).gross * 100) / 100;
  assert.equal(weekend.fields.weekendGross, expected);
  assert.match(weekend.note, /arvio 8 \+ 8 h/);
  // Two samples, no KTA, or a monthly wage: no weekend estimate.
  assert.equal(weekendEvidence(suggest(backup([1, 2].map(m => slip(m, {kta: 24}, lines))))), false);
  assert.equal(weekendEvidence(suggest(backup([1, 2, 3].map(m => slip(m, {}, lines))))), false);
  assert.equal(prefillFromHistory({...r, wageModel: "monthly"}, estimate).length, 0);
});

test("a failing or absurd weekend estimate fills nothing", () => {
  const r = {comparable: true, wageModel: "hourly", rateSamples: 3, ktaSamples: 1, avgHourlyRate: 20, ktaRate: 24};
  assert.equal(prefillFromHistory(r, () => { throw new Error("x"); }).length, 0);
  assert.equal(prefillFromHistory(r, () => ({gross: 0})).length, 0);
  assert.equal(prefillFromHistory(r, () => ({gross: 250000})).length, 0);
  assert.equal(prefillFromHistory(null, estimate).length, 0);
});
