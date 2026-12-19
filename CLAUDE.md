# CLAUDE.md

Read `AGENTS.md` first: it holds the shared rules, branches, tests and review guidelines for every agent here. Security and privacy rules are in `SECURITY.md`.

Notes for Claude Code:

- Develop on a `claude/...` branch and open the pull request against `pre-retail/v0.1-foundation-20261124` unless Teemu names another base. Merge it yourself (squash) when Codex's latest review on the current head has no open findings, all threads are answered and CI is green (Teemu's decision, 2026-12-12). A pull request into `main` (production) still needs Teemu's go. Never push straight to `main` or a release line. Hold the merge if Teemu says so.
- After opening a pull request, subscribe to its activity so Codex's review comments and CI results reach you. For each Codex comment: fix and push, or reply once in the thread with the reason. Codex re-reviews each push by itself; comment `@codex review` only if no review starts within a few minutes. Do not resolve a thread you have not addressed. Stop pushing if Teemu says stop.
- Reply to Teemu in Finnish.
- Codi leads planning and task routing through GitHub. You participate as assigned implementer, independent reviewer and existing gated squash-merge operator for the active pre-retail line. Never self-review or bypass CI; only Teemu authorizes production/main release. Keep all existing tax, privacy, testing and device review requirements.
- Playwright configs use channel "chromium". In the cloud container, wrap the config with `launchOptions.executablePath` pointing at the preinstalled Chromium; the wrapper must sit in the repo root because webServer paths are relative.
- Attach 360/390 px phone screenshots (and a desktop one) to UI pull requests.
