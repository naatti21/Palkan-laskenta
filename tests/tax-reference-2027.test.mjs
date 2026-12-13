import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The 2027 module imports "./net-reference-2026.mjs", the name it has in the
// Pre-retail build. Recreate that layout in a temporary directory.
const dir = await mkdtemp(join(tmpdir(), 'palkka-ref-2027-'));
await copyFile('beta-net-reference-2026.mjs', join(dir, 'net-reference-2026.mjs'));
await copyFile('pre-retail/tax-reference-2027.mjs', join(dir, 'tax-reference-2027.mjs'));
const base = await import(pathToFileURL(join(dir, 'net-reference-2026.mjs')).href);
const ref = await import(pathToFileURL(join(dir, 'tax-reference-2027.mjs')).href);

test('2027 reference: low, middle and high income anchors match published rates', () => {
  // net = gross × (100 − all-in tax %) / 100, Veronmaksajat 20.11.2026
  assert.equal(ref.referenceNet2027(20000).net, 18100);    // 9,5 %
  assert.equal(ref.referenceNet2027(40000).net, 30480);    // 23,8 %
  assert.equal(ref.referenceNet2027(56250).net, 38643.75); // 31,3 %
  assert.equal(ref.referenceNet2027(125000).net, 71500);   // 42,8 %
  for (const gross of [20000, 40000, 125000]) assert.equal(ref.referenceNet2027(gross).interpolated, false);
  assert.equal(Math.round(ref.referenceNet2027(20000).effectiveAllInPercent * 10) / 10, 9.5);
  assert.equal(Math.round(ref.referenceNet2027(125000).effectiveAllInPercent * 10) / 10, 42.8);
});

test('2027 reference interpolates linearly between published points', () => {
  // Halfway between 40 000 (30 480) and 45 000 (33 075).
  const mid = ref.referenceNet2027(42500);
  assert.equal(mid.net, 31777.5);
  assert.equal(mid.interpolated, true);
  // Just inside both ends of the table.
  assert.ok(ref.referenceNet2027(20001).net > 18100);
  assert.ok(ref.referenceNet2027(124999).net < 71500);
});

test('2027 reference never extrapolates outside 20 000–125 000 €', () => {
  for (const invalid of [null, undefined, '40000', 0, -1, 19999.99, 125000.01, 200000, Infinity, NaN]) {
    assert.equal(ref.referenceNet2027(invalid), null);
  }
});

test('2027 net rises with gross and the effective rate never falls', () => {
  let previous = null;
  for (let gross = 20000; gross <= 125000; gross += 250) {
    const point = ref.referenceNet2027(gross);
    if (previous) {
      assert.ok(point.net > previous.net, `net rises at ${gross}`);
      assert.ok(point.effectiveAllInPercent >= previous.effectiveAllInPercent - 1e-9, `rate at ${gross}`);
    }
    previous = point;
  }
});

test('planning year picks 2027 for 2027 and later, 2026 before that', () => {
  assert.equal(base.taxReferenceForPlanningYear(2026).year, 2026);
  assert.equal(base.taxReferenceForPlanningYear(2025).year, 2026);
  assert.equal(base.taxReferenceForPlanningYear(2027).year, 2027);
  assert.equal(base.taxReferenceForPlanningYear(2029).year, 2027);
  assert.equal(base.taxReferenceForPlanningYear(2027).text.badge, 'ennakkoarvio');
});
