import test from "node:test";
import assert from "node:assert/strict";
import { weekendsForNet } from "../pre-retail/target.mjs";

const series = (base, stepA, stepB) => Array.from({length: 53}, (_, n) => ({n, netA: base + n * stepA, netB: base - 2000 + n * stepB}));

for (const [name, base, step] of [["small", 18000, 250], ["medium", 40000, 600], ["large", 90000, 700]]) {
  test(`weekends needed for a net target, ${name} income`, () => {
    const data = series(base, step, step);
    assert.deepEqual(weekendsForNet(data, base), {A: 0, B: Math.ceil(2000 / step)});
    assert.deepEqual(weekendsForNet(data, base + 10 * step), {A: 10, B: 10 + Math.ceil(2000 / step)});
  });
}

test("cent drift does not add a weekend, unreachable is null, empty target is ignored", () => {
  assert.equal(weekendsForNet([{n: 0, netA: 0.1 + 0.7, netB: 0}], 0.8).A, 0);
  assert.deepEqual(weekendsForNet(series(1000, 1, 1), 999999), {A: null, B: null});
  for (const target of [0, -1, NaN]) assert.equal(weekendsForNet(series(1000, 1, 1), target), null);
});
