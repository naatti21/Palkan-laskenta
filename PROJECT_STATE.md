# PROJECT_STATE: Palkka (palkan-laskenta)

Updated: 2026-12-25 · Rules: `AGENTS.md`, `SECURITY.md`

## What it is

Offline-first phone PWA for Teemu's pay: reads payslip PDFs, tracks pay events and weekend work, and estimates net pay and tax-card effects. Finnish UI. No server; data stays in the browser (IndexedDB `palkka-pwa`).

## Lines and deploys

- `pre-retail/v0.1-foundation-20261124` ("Retail") is the active line. PRs target it; a push deploys palkka-pre-retail.pages.dev.
- `main` = production on GitHub Pages (naatti21.github.io/Palkan-laskenta). Since PR #107, `pages.yml` builds Retail (`PALKKA_PRODUCTION=1`). Retail reaches `main` only when Teemu says so ("vie") after testing Retail on his phone. Last sync: PR #110 (2026-12-14).
- `deploy/beta-compact-precision-20261106` (palkka-beta.pages.dev) is the old Beta line, no longer developed.

## Architecture and files

- Retail app: `pre-retail/` (entry, navigation, planner, charts, forecast, paycheck, prefill, tax-reference-2027) built by `scripts/build-pre-retail.mjs` (explicit `inputs` list: add new files and assets there and to the service worker).
- Shared modules in the repo root: `parser.js`, `pdf-reader.js` (pdfjs-dist), `payslip-layout.js` (position-based payslip reader), `payslip-proof.js` and `payslip-verify.js` (the check every import passes), `model.js`, `storage.js`, `learning.js`, `taxcard-forecast.js`, `beta-*.mjs`. Root `index.html`/`app.js` is the old prototype.
- Tax references: yearly data modules (`beta-net-reference-2026.mjs`, `pre-retail/tax-reference-2027.mjs`); procedure in `docs/tax-reference-yearly-update.md`.
- Product docs: `docs/pre-retail/` (release-readiness, roadmap, design-system, architecture-review).

## Done (Retail and production)

Laskuri with one headline A/B/C chart and the answer first, steps 1–5 below (#99, #100); Analyysi "Ennuste" topic with detailed curves and a yearly net target card (weekends needed on A and B, `pre-retail/target.mjs`, withholding model, value not stored); "Netto tilille" table for A/B, net €/h, optional own floor (#102, `pre-retail/paycheck.mjs`, a withholding model, not final tax); prefill of tax card A from the newest payslip + 16 h weekend estimate, touching only untouched fields (#109/#111); 2027 C reference by planning year (Veronmaksajat 20.11.2026 preliminary PDF).

Commercial look (2026-12-22, PR from `claude/project-thread-r6bsu0`): `pre-retail/home.mjs` replaces the compact view's opening blocks on Seuranta (latest pay, next payday estimate, year chart); figures come from the pure `home-model.mjs`. `product.css` and `planner-product.css` load last and hold the visual language. Example mode uses its own database `palkka-pwa-demo`, chosen in `storage.js` by a per-tab flag; import, restore and delete are hidden there. CSV export: `csv.mjs`. The 2027 tax card reminder has fixed dates from vero.fi: check the source before adding another year.

PDF import for other employers (2026-12-22, same PR): `payslip-layout.js` reads columns, label-above-value boxes and Finnish/Swedish/English labels. `payslip-verify.js` is the common check for every reader, also the old one and the learned labels: gross, every deduction (also unknown rows) and the paid amount must add up to the cent, dates must be unambiguous and the year total must be labelled as such. Otherwise only the open fields are asked, with the row of the PDF. The invented corpus in `tests/payslip-corpus/` has its right answers in `expected.csv` and runs through the real file input in `tests/pre-retail/pdf-corpus.spec.mjs`. See `docs/pdf-tuonti.md`.

Learning rows (2026-12-24): a payslip whose sums fit but has a row with a strange name is asked once. Saving it unchanged stores a hash of the row name in the learned profile (`rows`), and `proveAmounts(..., accepted)` skips it next time. Pay rows that look like information (KTA, keskituntiansio, lomapäivät) count when the taxable pay needs them.


Sums that do not fit (2026-12-24, second round): Teemu's January payslip still asked with "eivät täsmää sentilleen" (his screenshot was from the version before #127, but #127 did not cover this either). `proveAmounts` now looks for up to four rows that explain the difference, also rows that look like information, and asks once by name. If none do, it returns `calculation`, which the review shows. An unchanged save sets `readingConfirmed` in the learned profile; after that clearly named amounts (`clearlyNamed` in `payslip-layout.js`) save although the sums do not fit. Which row his real payslip has is not known.

Pay rows and worktime bank (2026-12-24, third round): reader 0.5.0 (#121) deleted every pay row whose hours × price was not the amount (percentage rows such as holiday bonus) and emptied all bank, overtime and Sunday hours with it. Reader 0.5.1 keeps the row and drops only its own hours. `pay-rows.js` reads the saved rows for Analyysi; `fillFromSamePdf` completes a record when the same PDF is chosen again, and a notice shows how many 0.5.0 records remain. `bank-ledger.js` and `pre-retail/bank.mjs` hold confirmed bank balances and compare them with the payslips on a day. Clearing the history now also removes income sources and balances. Rules, limits and law sources: `docs/palkkarivit-ja-tyoaikapankki.md`.

Rows without pay codes (2026-12-25, reader 0.6.0): `readPayRows` in `payslip-layout.js` reads every pay and deduction row by its place. A kind comes from the name only; no employer's pay codes are left in the code (Teemu's wish). `nameRows` in `pay-rows.js` gives a strange name the kind the user picked in Analyysi, or the one the same code has on another row of the same income source; it runs when records are shown, storage is not changed. Every record keeps `rowGap` and `netGap`, and Analyysi tells which payslips the rows explain to the cent. `tests/payslip-corpus/fresh.mjs` holds templates written after the reader: add new ones there first and measure before fixing. Results: `docs/pdf-tuonti.md`.

Basic pay (2026-12-25, reader 0.6.1): `base-pay.js` splits each payslip into basic pay and the rest, `pre-retail/base-pay-view.mjs` shows it in Analyysi > Palkat with pay level, months, missing pay and a choice for every premium. A premium belongs to the basic pay when it is paid for the same hours as the work or stays the same; otherwise the user is asked, and the answer (`base_premium` or `incentive`) is kept with the row names. Overtime rows with only the increase have their basic pay on the work row, so it is taken off. Reader 0.6.1 leaves out "INFO" rows and repeats in the plural: 0.6.0 took one for a public holiday row of the same amount. Reader 0.6.2 leaves out holiday pay repeated in the summary ("Lomarahat"), and `nameRows` drops it from records saved earlier. Reader 0.6.3 (2026-12-25) keeps facts of the second page out of the pay rows and no longer loses a dated pay row above another dated row; `withoutFacts` in `parser.js` proves from the paid amount which rows are facts, also for saved records. Rules: `docs/palkkarivit-ja-tyoaikapankki.md`.

## Known issues and open work

- Laskuri's own basic pay suggestion is still hourly pay × weekly hours × 52. Next: a yearly estimate from `base-pay.js`, with holiday pay and holiday bonus as their own items.

- The self-check proves amounts, not kinds: a row with a wrong kind still adds up.

- PR #113 (Codex, draft): Laskuri shows all five steps and missing confirmations at the top; awaits Claude's review.
- PRs #94/#95 (2027 Helsinki tax references) superseded by #100; can be closed, Teemu has not answered. Many stale Oct–Nov stacked PRs remain open.
- Release readiness (`docs/pre-retail/release-readiness.md`): real-device testing and tax verification still outstanding.
- No genuine PDF of any payroll system has been tested, only invented files and structures copied from public pictures. Check real payslips, also Teemu's own, on the owner's device, never in the repo. Untested systems are listed in `docs/pdf-tuonti.md`.
- Beta suite has a timing flake (`#backupStatus` "Palautus valmis" 5 s) and a date-dependent test in `tests/beta/entry.spec.mjs`.

## Technical findings

- A new service worker waits while any tab of the app is open; a reload keeps the old version (Teemu's phone, 2026-12-24). `pre-retail/update.mjs` offers a "Päivitä" button. Versions before it still need every tab closed once.
- `prepare-pdfjs.mjs` copies the legacy build of pdf.js. The modern one needs functions such as `Map.getOrInsertComputed` that year-old browsers lack; the CI browser is older than the one in the cloud container.
- CI once timed out before any test because apt's mirror did not answer during `playwright install --with-deps`. `scripts/install-browser.sh` limits each attempt and retries.
- Text fixtures in `tests/fixtures/` are extracts without all deductions, so as PDFs they go to review on purpose.
- The Beta PDF import flake came from a file chosen before `app.js` bound its handler: the change event was lost. `app.js` now handles a waiting file after start. The same happened to a tap on the Beta tabs and stopped the first Retail publish of PR #121; the tabs are now disabled until `app.js` listens, like in Retail.
- Tests must pin the clock; an unpinned tax-card test broke after 2026-12-07.
- Playwright configs use channel "chromium"; in the cloud container wrap the config with `launchOptions.executablePath` and keep the wrapper in the repo root (webServer paths are relative).
- Retail and production share IndexedDB `palkka-pwa` on github.io; pages.dev data moves via Asetukset > Vie/Palauta varmuuskopio.
- Merging into `main` alone did not change the live site before #107 (pages.yml deployed the old root app).

## Decisions

- Laskuri keeps one big chart; other charts live in Analyysi.
- Retail first, `main` only on Teemu's word. Claude leads, arranges independent review and follows the merge gates in `AGENTS.md`.
- Images and fixtures never contain real payslip data.

## Next

Review #113; 2027 tax table when Verohallinto publishes the final one; Teemu's phone test of Retail before the next sync to `main`.
