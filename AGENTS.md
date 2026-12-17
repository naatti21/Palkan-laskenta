# AGENTS.md: Palkka (palkan-laskenta)

Shared rules for every coding agent in this repository (Claude Code, ChatGPT Codex, Kimi Code and others).
Claude-specific notes are in `CLAUDE.md`; security and privacy review rules are in `SECURITY.md`.

## Project memory: PROJECT_STATE.md

`PROJECT_STATE.md` is the short, current picture of this project: what it does, where things are, what is done, known bugs, findings, failed approaches, decisions and remaining work. It lets a fresh session continue without earlier conversations.

- Read it at the start of a session, before investigating the code. Trust it instead of re-exploring the repository, and check only what your task touches.
- Update it in the same pull request after a significant change: a new feature, a changed architecture or flow, a bug found or fixed, a dead end, or a decision by Teemu. Edit the right section in place and delete what is no longer true; it is not a log. Keep it under about 150 lines.
- Keep context small: use targeted searches (`git grep`, `rg`, `sed -n`) instead of reading whole files, cap terminal output (`| head`, quiet flags), skip unrelated directories and generated or minified files, and keep reports and pull request descriptions short.
- Reviewers: a pull request that changes behaviour, architecture or known issues without updating `PROJECT_STATE.md` gets one non-blocking note, never a P1 or P2 finding.

## How we work together

The owner is Teemu (`naatti21`). Agents collaborate through GitHub pull requests so that he does not have to relay messages.

1. **Author** (usually Claude; Codex or Kimi for delegated work and graphics) works on a branch (`claude/...`, `codex/...`, `kimi/...`) and opens a pull request against the active line (below). The description says what changed, why, how it was tested and which widths were checked.
2. **Reviewer** (usually Codex; Claude reviews Codex's pull requests) reviews the pull request automatically using the guidelines below.
3. The author answers every review comment: fixes it and pushes, or replies once with the reason it should stay as it is. Codex reviews automatically when a pull request is opened and again on each new push. If no review starts within a few minutes, comment `@codex review` on the pull request.
4. **Claude merges** (squash) pull requests into the active line once Codex's latest review on the current head has no open findings, every review thread is answered and CI is green. Teemu decided this on 2026-12-12. Teemu can stop any merge by saying so in the pull request or thread.

Bringing the active line into `main` (production) stays Teemu's decision after he has tested Retail on his phone. No agent pushes straight to `main` or a release line, force-pushes shared branches or deletes others' branches. Codex and Kimi do not merge Claude's pull requests; Claude merges theirs only after reviewing them.

If the author and reviewer disagree after one round, leave the thread open and let Teemu decide. Do not loop.

Write pull request descriptions and review comments in Finnish. The app UI is Finnish.

## Who does what

Claude is the lead and planner. Codex and Kimi are Claude's assistants, and each gets the kind of work it is best at. Teemu owns the project, can reassign any task and has the final word.

| Agent | Role | Gets this kind of work | Branch |
| --- | --- | --- | --- |
| **Claude** (Claude Code) | Lead, planner, main implementer | Plans and splits the work, writes the issues for others, implements core features and tests, reviews the assistants' pull requests, merges, checks every surface with screenshots | `claude/...` |
| **Codex** (ChatGPT Codex, GPT-6.3 Astra) | Reviewer and visual assistant | Reviews every pull request (Review guidelines below); images and graphics (icons, illustrations, empty-state art); UI and chart mockups before a UI change; Teemu's screen recordings to bug reports; small fixes found in review | `codex/...` |
| **Kimi** (Kimi Code CLI, Moonshot) | Bulk and long-context assistant | Well-defined, mechanical work over many files: test coverage for existing code, repetitive refactors, translations and UI text passes, data and research tables with a source for every value, documentation; a second-opinion review when Claude asks for one | `kimi/...` |

The author never reviews its own pull request. Codex and Kimi do not merge; Claude merges their pull requests only after reviewing them against this file.

### How Claude delegates

Claude hands work over in writing on GitHub, so nobody has to relay messages and every task has a record:

1. **Issue first.** Claude opens an issue with the goal, the files to touch, what not to touch, acceptance criteria and the checks to run, and labels it `agent:codex` or `agent:kimi`.
2. **Codex** is started by a comment that mentions `@codex` with the task (for example `@codex make the empty-state illustration described in this issue`), on the issue or on a pull request. `@codex review` asks for a review. Codex answers on GitHub and opens a `codex/...` pull request.
3. **Kimi** has no GitHub bot. Teemu starts Kimi Code on his PC with the prompt Claude gives him (below); Kimi reads this file, works on a `kimi/...` branch and opens a pull request that says `Closes #12`.
4. The assistant's pull request goes through the normal loop: review, answer every comment, CI green, Claude merges.

What Claude can and cannot do: Claude can write issues, labels and `@codex` comments, review and merge. Claude cannot start a Kimi session, see the assistants' own chats or order another service directly.

### Ready-to-copy prompt for Teemu

Whenever a task needs an agent Claude cannot start itself (Kimi always; Codex when an `@codex` comment gets no answer within a few minutes, or the task needs the Codex app, such as image generation from Teemu's own sketch), Claude gives Teemu, in the same reply:

- **who** gets it, in one line (for example "Anna tämä Kimi Codelle Majakka-reposta" or "Anna tämä Codexille, repo osakevahti"), and
- **one copyable block** that works on its own: the repository and base branch, the issue link, the goal, the files to touch and not to touch, the acceptance criteria, the checks to run and "open a pull request against <base> that says Closes #N, and follow AGENTS.md".

Teemu only pastes the block. When the pull request appears, Claude reviews it as usual.

### Images and mockups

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
