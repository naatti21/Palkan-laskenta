import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Production (GitHub Pages) publishes the Retail build. Check the production
// edition at the local origin and the guards that keep it on main only.
// The build copies the local PDF.js runtime, which CI prepares only for browser tests.
execFileSync(process.execPath, ['scripts/prepare-pdfjs.mjs'], {stdio: 'pipe'});
const build = env => execFileSync(process.execPath, ['scripts/build-pre-retail.mjs'], {
  env: {...process.env, GITHUB_REF_NAME: '', PALKKA_PRODUCTION: '', ...env}, stdio: 'pipe'
});

test('production edition keeps the installed app identity and drops pre-retail labels', async () => {
  const out = await mkdtemp(join(tmpdir(), 'palkka-prod-'));
  build({PRE_RETAIL_ORIGIN: 'http://127.0.0.1:4190', PALKKA_PRODUCTION: '1', PRE_RETAIL_OUTPUT: out});
  const info = JSON.parse(await readFile(join(out, 'build-info.json'), 'utf8'));
  assert.equal(info.environment, 'production');
  assert.equal(info.version, 'Palkka 0.1');
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /<title>Palkka<\/title>/);
  assert.doesNotMatch(html, /PRE-RETAIL|Pre-retail v0\.1/);
  const manifest = JSON.parse(await readFile(join(out, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.id, './');
  assert.equal(manifest.name, 'Palkka');
  await assert.rejects(stat(join(out, '_headers')));
  const worker = await readFile(join(out, 'sw.js'), 'utf8');
  assert.match(worker, /palkka-pwa-v/); // removes the old production app's caches
  await stat(join(out, 'experiments/year-planner/pre-retail-planner.mjs'));
});

test('production origin builds only from main with the production flag', () => {
  const origin = 'https://naatti21.github.io';
  assert.throws(() => build({PRE_RETAIL_ORIGIN: origin, PALKKA_PRODUCTION: '1', GITHUB_REF_NAME: 'pre-retail/v0.1-foundation-20261124'}));
  assert.throws(() => build({PRE_RETAIL_ORIGIN: origin, GITHUB_REF_NAME: 'main'}));
  assert.throws(() => build({PRE_RETAIL_ORIGIN: 'https://palkka-pre-retail.pages.dev', PALKKA_PRODUCTION: '1',
    GITHUB_REF_NAME: 'pre-retail/v0.1-foundation-20261124'}));
  assert.throws(() => build({PRE_RETAIL_ORIGIN: 'https://example.com', PALKKA_PRODUCTION: '1', GITHUB_REF_NAME: 'main'}));
});
