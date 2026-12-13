import test from "node:test";
import assert from "node:assert/strict";
import {paycheckView} from "../pre-retail/paycheck.mjs";

const input = {baseGross: 26000, raise: 0, raiseMonth: 1, grossPerWeekend: 1000, hours: 16,
  rate: 20, extraRate: 50, otherDeductions: 10};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.005, `${actual} != ${expected}`);

for (const [baseGross, rate, extraRate, two, month, within, over] of [
  [26000, 20, 50, 700, 1516.67, 700, 400],
  [52000, 30, 52, 1200, 2600, 600, 380],
  [104000, 40, 55, 2000, 4333.33, 500, 350]
]) test(`paycheck net at ${baseGross} €`, () => {
  const view = paycheckView({...input, baseGross, rate, extraRate});
  near(view.base2w, two);
  near(view.baseMonth, month);
  near(view.weekendWithin, within);
  near(view.weekendOver, over);
  near(view.hourWithin, within / 16);
  near(view.hourOver, over / 16);
});

test("raise is averaged over the year like the annual model", () => {
  near(paycheckView({...input, raise: 12, raiseMonth: 7}).base2w, 742);
});

test("no hours gives no hourly figure, bad input gives nothing", () => {
  assert.equal(paycheckView({...input, hours: 0}).hourWithin, null);
  assert.equal(paycheckView({...input, rate: NaN}), null);
});
