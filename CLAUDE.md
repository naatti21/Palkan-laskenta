# CLAUDE.md

Read `AGENTS.md` first: it holds the shared rules, branches, tests and review guidelines for every agent here. Security and privacy rules are in `SECURITY.md`.

Notes for Claude Code (only when Teemu or Codi explicitly invites you):

- Develop on a `claude/...` branch and open the pull request against `pre-retail/v0.1-foundation-20261124` unless Teemu names another base. Do not merge; Codi owns the gated squash-merge decision. A pull request into `main` (production) still needs Teemu's go. Never push straight to `main` or a release line. Hold the merge if Teemu says so.
- After opening a pull request, subscribe to its activity so Codex's review comments and CI results reach you. For each Codex comment: fix and push, or reply once in the thread with the reason. Verify that a separate review exists for the exact current head. Request `@codex review` only when the repository integration is available and a review is needed. Do not resolve a thread you have not addressed. Stop pushing if Teemu says stop.
- Reply to Teemu in Finnish.
- Codi leads the work through GitHub Issues and PRs. Join only when explicitly invited as a scoped implementer or independent reviewer. Never merge, publish, self-review, or bypass required checks. Follow `AGENTS.md` and the existing branch, data, testing, and approval rules.
- Playwright configs use channel "chromium". In the cloud container, wrap the config with `launchOptions.executablePath` pointing at the preinstalled Chromium; the wrapper must sit in the repo root because webServer paths are relative.
- Attach 360/390 px phone screenshots (and a desktop one) to UI pull requests.
