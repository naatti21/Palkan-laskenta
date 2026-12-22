# PROJECT_STATE: Palkka (palkan-laskenta)

Updated: 2026-12-22 · Rules: `AGENTS.md`, `SECURITY.md`

## What it is

Offline-first phone PWA for Teemu's pay: reads payslip PDFs, tracks pay events and weekend work, and estimates net pay and tax-card effects. Finnish UI. No server; data stays in the browser (IndexedDB `palkka-pwa`).

## Lines and deploys

- `pre-retail/v0.1-foundation-20261124` ("Retail") is the active line. PRs target it; a push deploys palkka-pre-retail.pages.dev.
- `main` = production on GitHub Pages (naatti21.github.io/Palkan-laskenta). Since PR #107, `pages.yml` builds Retail (`PALKKA_PRODUCTION=1`). Retail reaches `main` only when Teemu says so ("vie") after testing Retail on his phone. Last sync: PR #110 (2026-12-14).
- `deploy/beta-compact-precision-20261106` (palkka-beta.pages.dev) is the old Beta line, no longer developed.

## Architecture and files

- Retail app: `pre-retail/` (entry, navigation, planner, charts, forecast, paycheck, prefill, tax-reference-2027) built by `scripts/build-pre-retail.mjs` (explicit `inputs` list: add new files and assets there and to the service worker).
- Shared modules in the repo root: `parser.js`, `pdf-reader.js` (pdfjs-dist), `payslip-layout.js` (position-based payslip reader), `model.js`, `storage.js`, `learning.js`, `taxcard-forecast.js`, `beta-*.mjs`. Root `index.html`/`app.js` is the old prototype.
- Tax references: yearly data modules (`beta-net-reference-2026.mjs`, `pre-retail/tax-reference-2027.mjs`); procedure in `docs/tax-reference-yearly-update.md`.
- Product docs: `docs/pre-retail/` (release-readiness, roadmap, design-system, architecture-review).

## Done (Retail and production)

Laskuri with one headline A/B/C chart and the answer first, steps 1–5 below (#99, #100); Analyysi "Ennuste" topic with detailed curves; "Netto tilille" table for A/B, net €/h, optional own floor (#102, `pre-retail/paycheck.mjs`, a withholding model, not final tax); prefill of tax card A from the newest payslip + 16 h weekend estimate, touching only untouched fields (#109/#111); 2027 C reference by planning year (Veronmaksajat 20.11.2026 preliminary PDF).

Commercial look (2026-12-22, PR from `claude/project-thread-r6bsu0`): `pre-retail/home.mjs` replaces the compact view's opening blocks on Seuranta (latest pay, next payday estimate, year chart); figures come from the pure `home-model.mjs`. `product.css` and `planner-product.css` load last and hold the visual language. Example mode uses its own database `palkka-pwa-demo`, chosen in `storage.js` by a per-tab flag; import, restore and delete are hidden there. CSV export: `csv.mjs`. The 2027 tax card reminder has fixed dates from vero.fi: check the source before adding another year.

PDF import for other employers (2026-12-22, same PR): `payslip-layout.js` reads columns, label-above-value boxes and Finnish/Swedish/English labels. Its values save without review only when gross, deductions and net add up to the cent. The line-based parser keeps priority for structures it knew. Pay line categories follow the label before the code number, because codes differ between employers. See `docs/pdf-tuonti.md`.

## Known issues and open work

- PR #113 (Codex, draft): Laskuri shows all five steps and missing confirmations at the top; awaits Claude's review.
- PRs #94/#95 (2027 Helsinki tax references) superseded by #100; can be closed, Teemu has not answered. Many stale Oct–Nov stacked PRs remain open.
- Release readiness (`docs/pre-retail/release-readiness.md`): real-device testing and tax verification still outstanding.
- PDF import is tested with 32 synthetic layouts only. Real payslips from other employers are untested; check them on the owner's device, never in the repo. Gaps are listed in `docs/pdf-tuonti.md`.
- Beta suite has a timing flake (`#backupStatus` "Palautus valmis" 5 s) and a date-dependent test in `tests/beta/entry.spec.mjs`.

## Technical findings

- The Beta PDF import flake came from a file chosen before `app.js` bound its handler: the change event was lost. `app.js` now handles a waiting file after start.
- Tests must pin the clock; an unpinned tax-card test broke after 2026-12-07.
- Playwright configs use channel "chromium"; in the cloud container wrap the config with `launchOptions.executablePath` and keep the wrapper in the repo root (webServer paths are relative).
- Retail and production share IndexedDB `palkka-pwa` on github.io; pages.dev data moves via Asetukset > Vie/Palauta varmuuskopio.
- Merging into `main` alone did not change the live site before #107 (pages.yml deployed the old root app).

## Decisions

- Laskuri keeps one big chart; other charts live in Analyysi.
- Retail first, `main` only on Teemu's word. Codi coordinates independent review and follows the merge gates in `AGENTS.md`.
- Images and fixtures never contain real payslip data.

## Next

Review #113; 2027 tax table when Verohallinto publishes the final one; Teemu's phone test of Retail before the next sync to `main`.
