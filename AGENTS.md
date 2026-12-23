# AGENTS.md: Palkka (palkan-laskenta)

Shared rules for every coding agent in this repository (Claude Code, ChatGPT Codex, Kimi Code and others).
Claude-specific notes are in `CLAUDE.md`; security and privacy review rules are in `SECURITY.md`.

## Project memory: PROJECT_STATE.md

`PROJECT_STATE.md` is the short, current picture of this project: what it does, where things are, what is done, known bugs, findings, failed approaches, decisions and remaining work. It lets a fresh session continue without earlier conversations.

- Read it at the start of a session, before investigating the code. Trust it instead of re-exploring the repository, and check only what your task touches.
- Update it in the same pull request after a significant change: a new feature, a changed architecture or flow, a bug found or fixed, a dead end, or a decision by Teemu. Edit the right section in place and delete what is no longer true; it is not a log. Keep it under about 150 lines.
- Keep context small: use targeted searches (`git grep`, `rg`, `sed -n`) instead of reading whole files, cap terminal output (`| head`, quiet flags), skip unrelated directories and generated or minified files, and keep reports and pull request descriptions short.
- Reviewers: a pull request that changes behaviour, architecture or known issues without updating `PROJECT_STATE.md` gets one non-blocking note, never a P1 or P2 finding.

## Codi-led coordination and GitHub collaboration

Owner: Teemu (`naatti21`). **Codi** is the designated Codex coordination role: it leads planning, task routing, progress checks and final reporting. Codi is a role in a specifically started Codex session, **not** a separate always-on bot or GitHub identity. Teemu has final authority and can pause, redirect or cancel any task.

**GitHub is the durable, shared message board.** Issues hold assignments and decisions, pull requests hold code changes, reviews and CI results. Do not require Teemu to relay agent messages that can be recorded in the relevant issue/PR. Do not presume that a GitHub mention, an instruction file or a comment automatically wakes Claude, Codex or Kimi: start and connect those agents only through a supported integration or an explicit session.

### Roles and independence

| Participant | Responsibility | Branch |
| --- | --- | --- |
| **Codi** (designated Codex coordinator) | Owns scope, task routing, acceptance evidence and gated merge decisions; may implement and merge its own work after independent review under step 6 | `codex/codi-...` |
| **Codex implementer / tester** (separate task session when possible) | Targeted coding, tests, bug fixes, UI prototypes and repeatable verification | `codex/...` |
| **Claude Code** | Invited only: scoped implementer or independent reviewer. No standing assignment, leadership, merge, or release authority. | `claude/...` |
| **Kimi Code** (optional) | Large bounded mechanical changes, migrations, tests, translations and source-backed tables; may require Teemu to start a local session | `kimi/...` |
| **Teemu** | Product decisions, sensitive approvals, stopping work and final say | — |

The change author cannot be the only reviewer of the same change. A Codi/Codex implementation requires an independent reviewer in a separate session (Claude only by explicit invitation); if none is available, mark review PENDING and request Teemu's decision. Never claim independent review when it did not occur. Keep the existing repository-specific tests, security and quality gates below.

### Native Codex teamwork for large work

- Codi leads as soon as the task starts. By default Codi does the work itself, because every subagent spends the same usage limit. Codi starts native Codex subagents without waiting for Teemu to ask again only when the work is large and splits into clearly independent parts, and then with the smallest useful team. The separate independent reviewer that the merge rules require is always kept.
- When a team is used, split responsibilities deliberately: an implementer owns the change, a tester (only when testing is a large job of its own) prepares checks and tests the resulting change, and an independent reviewer examines the final diff at the exact PR head. Run independent work in parallel (for example implementation and test design); run checks that depend on the diff after it exists. Do not assign multiple agents to edit the same files or share a writable branch.
- Use the named project roles where the current client actually loads them. Otherwise, use built-in native agents with explicit, separate tasks. If delegation is unavailable, state that plainly and leave required independent review pending. Never report a simulated role as an agent run. Claude joins only when explicitly invited and has no merge or release authority.
- Codi checks the evidence and records in the existing GitHub issue or PR who did what, the exact commit, tests actually run or skipped, and unresolved findings. This default does not expand permissions or replace any existing review, CI, merge, or release approval.

### Issue-to-PR handoff protocol

1. **Codi scopes an issue** before nontrivial work: desired outcome, links to project context, intended base branch, in-scope/out-of-scope paths, acceptance criteria, risk, verification commands, responsible agent, and current status (`BACKLOG / READY / IN PROGRESS / REVIEW / BLOCKED / DONE`).
2. **Claim ownership publicly** in an issue comment before editing; other agents check the issue and open PRs first to avoid duplicate work. Independent agents use separate branches/worktrees. No simultaneous edits on one shared branch.
3. **Implementer opens a PR** against the issue's correct base branch. PR body links `Closes #N` when appropriate and states scope, tests actually run, screenshots if UI, risks, and work left undone.
4. **Review and discussion stay on GitHub** in PR reviews/comments. Respond to findings with a fix or one reasoned response; if there is a dispute after one round, involve Teemu rather than looping. If a mention such as `@codex review` is used, verify that an actual review arrived.
5. **Codi tracks the outcome** in the issue: PR link, latest verified CI/test state, accepted or unresolved findings, and next owner/action. It never describes an unrun test as passing. Use `PROJECT_STATE.md` where present for durable project state, not as a chat log.
6. **Codi owns merge decisions and is the only agent authorized to perform a gated squash merge.** Teemu authorizes Codi to implement and squash merge routine changes, including Codi’s own work, after a separate agent who did not author the change approves the final commit. Self-review never qualifies. Escalate major decisions, material risks and any separately required approvals to Teemu. Use the repository's authorized target branch. Before merging, verify a genuinely independent review of the exact current head, no unresolved findings, all review threads addressed, required CI green, and project-specific tests, security, and approval gates satisfied. Any new push invalidates the previous review. If no CI applies to the change, passing documented local checks suffice without another exception from Teemu. Record the commands, results and tested commit in the PR. Never substitute local checks for a required CI job that is missing, pending or failing. If a distinct review, required check, or approval is missing, or Teemu says stop, do not merge. No direct pushes to protected/default/release branches, force-pushes to shared branches, deletion of others' branches, or unauthorized deployments. An instruction file does not grant GitHub permissions or production approval.

Palkka: routine work targets `pre-retail/v0.1-foundation-20261124`. Teemu alone authorizes promotion to `main` after testing Retail on his phone. Follow `SECURITY.md`, tax verification and existing release gates; use no real payslips or personal data in GitHub or tests.

PRs, issues and review conversation are written in Finnish for Teemu. Preserve the project's existing code/UI language and local validation rules.

### Handoff when an agent cannot be started directly

Codi posts a complete issue comment and gives Teemu one copyable prompt with repository, base, issue URL, assigned agent, allowed files, acceptance checks and instruction to return a PR. Claude participates only when Teemu or Codi explicitly requests a scoped visit; starting it still requires a supported connection or session. GitHub comments are the shared record, **not** a guarantee that another agent has read them.

### Images and mockups

Generated assets go in a pull request like any other change, with the prompt or source noted in the description:

- App icons: `icon-192.png` and `icon-512.png` in the repo root (also referenced by `manifest.webmanifest`).
- Other shipped images: `pre-retail/assets/`. `scripts/build-pre-retail.mjs` copies files from an explicit list, so add every new asset to its `inputs`, and to the service worker cache if it must work offline.
- Mockups and visual explorations that are not shipped: `docs/design/`.
- Keep images small (icons under 50 KB, illustrations under 300 KB). Images must never contain real payslip data; use obviously synthetic numbers.

## Codex skills and tools

Repository skills for Codex are in `.agents/skills/` (Codex reads them by itself; in the CLI or app they can also be called with `$<name>`):

- `pr-review`: how to review a pull request here, which checks to run, P1/P2, GitHub suggestion blocks and the `needs-phone-test` label.
- `ui-mockup`: sketch or screenshot to a clickable HTML mockup at 320–390 px and 1280 px, in `docs/design/<topic>/`, before a larger UI change.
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
