# AGENTS.md: Palkka (palkan-laskenta)

Shared rules for every coding agent in this repository (Claude Code, ChatGPT Codex and others).
Claude-specific notes are in `CLAUDE.md`; security and privacy review rules are in `SECURITY.md`.

## How we work together

The owner is Teemu (`naatti21`). Agents collaborate through GitHub pull requests so that he does not have to relay messages.

1. **Author** (usually Claude; Codex for delegated work and graphics) works on a branch (`claude/...`, `codex/...`) and opens a pull request against the active line (below). The description says what changed, why, how it was tested and which widths were checked.
2. **Reviewer** (usually Codex; Claude reviews Codex's pull requests) reviews the pull request automatically using the guidelines below.
3. The author answers every review comment: fixes it and pushes, or replies once with the reason it should stay as it is. Codex reviews automatically when a pull request is opened and again on each new push. If no review starts within a few minutes, comment `@codex review` on the pull request.
4. **Claude merges** (squash) pull requests into the active line once Codex's latest review on the current head has no open findings, every review thread is answered and CI is green. Teemu decided this on 2026-12-12. Teemu can stop any merge by saying so in the pull request or thread.

Bringing the active line into `main` (production) stays Teemu's decision after he has tested Retail on his phone. No agent pushes straight to `main` or a release line, force-pushes shared branches or deletes others' branches. Codex does not merge Claude's pull requests; Claude merges Codex's only after reviewing them.

If the author and reviewer disagree after one round, leave the thread open and let Teemu decide. Do not loop.

Write pull request descriptions and review comments in Finnish. The app UI is Finnish.

## Who does what

Claude leads the work and Codex is Claude's assistant. Each does what it is best at:

- **Claude: lead and implementation.** Plans the work, writes code and tests, opens pull requests, fixes review comments, writes release notes and checks each change on every surface with screenshots. Claude decides which subtasks to hand to Codex.
- **Codex / ChatGPT: assistant.** Reviews every pull request (see Review guidelines); makes images and graphics (icons, illustrations, empty-state art, UI and chart mockups, visual explorations before a UI change); takes subtasks Claude or Teemu delegates to it. Codex opens its own pull request only for delegated work or graphics, and Claude reviews those.
- Teemu can reassign any task. The author never reviews its own pull request.

Generated assets go in a pull request like any other change, with the prompt or source noted in the description:

- App icons: `icon-192.png` and `icon-512.png` in the repo root (also referenced by `manifest.webmanifest`).
- Other shipped images: `pre-retail/assets/`. `scripts/build-pre-retail.mjs` copies files from an explicit list, so add every new asset to its `inputs`, and to the service worker cache if it must work offline.
- Mockups and visual explorations that are not shipped: `docs/design/`.
- Keep images small (icons under 50 KB, illustrations under 300 KB). Images must never contain real payslip data; use obviously synthetic numbers.

## Codex skills and tools

Repository skills for Codex are in `.agents/skills/` (Codex reads them by itself; in the CLI or app they can also be called with `$<name>`):

- `pr-review`: how to review a pull request here, which checks to run, P1/P2, GitHub suggestion blocks and the `needs-phone-test` label.
- `ui-mockup`: sketch or screenshot to a clickable HTML mockup at 320–390 px and 1280 px, in `docs/design/<topic>/`, before Claude implements a larger UI change.
- `video-bug-report`: Teemu's screen recording to a GitHub issue with steps to reproduce, with payslip data replaced by synthetic values.
- `long-data-task`: long delegated data work, above all the yearly tax reference update, run in Codex persistent mode with an official source for every value.

The label `needs-phone-test` marks pull requests and issues that CI cannot prove and Teemu must check on his phone; the author lists exactly what to check.

## Branches and deploys

- **Active line: `pre-retail/v0.1-foundation-20261124`** ("Retail"). Feature and fix pull requests target it. A push to it publishes palkka-pre-retail.pages.dev; pull requests into it run `.github/workflows/pre-retail.yml` (`npm run test:pre-retail`).
- **`main` is production.** A green Quality gate on `main` deploys GitHub Pages (`pages.yml`). Pre-retail reaches `main` only by a pull request that Teemu decides on, after he has tested Retail on his phone.
- `deploy/beta-compact-precision-20261106` (Beta) is legacy; do not target it unless asked.
- Production gates still open: `docs/pre-retail/release-readiness.md` (real devices, tax verification, HTTPS origin and data migration).

## Code map

- Pre-retail app: `pre-retail/` (entry, navigation, planner, charts, forecast) built by `scripts/build-pre-retail.mjs`, plus shared modules in the repo root (`parser.js`, `model.js`, `storage.js`, `learning.js`, `taxcard-forecast.js`, `beta-*.mjs`).
- Tax references: yearly data modules (for example `beta-net-reference-2026.mjs`). The yearly update procedure is `docs/tax-reference-yearly-update.md`.
- Plain browser JS, ES modules, no framework, no bundler. Storage is IndexedDB (`palkka-pwa`), works offline through a service worker.

## Tests

Run what your change touches before asking for review, and list the results in the pull request:

```
npm ci
node --test tests/*.test.mjs          # logic tests
npm run test:pre-retail               # Playwright, pre-retail candidate (320–1280 px)
npm run test:e2e                      # older Playwright suite (Quality gate)
```

Dates: tests must not depend on today's date. Pin the clock (an unpinned tax card test broke after 2026-12-07).

## UI rule: every surface

Every UI change must look sensible on every surface: the phone is the main one (check 320, 360 and 390 px), and the desktop browser (1280 px) must also look sensible. Check each and attach or describe screenshots. Show the answer first; keep details collapsible. Laskuri keeps one headline chart; other charts belong in Analyysi.

## Review guidelines

Reviewers: flag these as P1 (must fix before merge):

- **Wrong money or tax.** Any change to net/gross, withholding, tax card, A/B/C or yearly reference calculations without tests covering small, medium and large incomes and the tax brackets. Cents must not drift (no float accumulation without rounding at the defined points).
- **Invented tax data.** A tax reference year or value that is guessed, extrapolated without saying so, or lacks a source and date. A preliminary source must be labelled preliminary in the UI.
- **Data loss.** Changes to IndexedDB schema, stored records, backup JSON or the service worker cache that can lose or duplicate existing history without a migration and a test.
- **Privacy.** Anything in `SECURITY.md`, especially real payslips or personal data in the repo, tests, logs or screenshots.
- **Wrong target.** A pull request into `main` that was not asked for, or a change that would deploy production by accident.
- A test that was removed, skipped or weakened to get green, or a new test that depends on the current date.
- A UI change that breaks the 320–390 px phone layout (overflow, overlapping text, unreachable controls) or was not checked there.

Flag as P2 (worth fixing, not blocking): unclear Finnish UI text, missing tests for new logic, dead code, docs that no longer match behaviour.

Do not comment on formatting or style that the surrounding code already uses.
