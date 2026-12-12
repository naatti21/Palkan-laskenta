# CLAUDE.md

Read `AGENTS.md` first: it holds the shared rules, branches, tests and review guidelines for every agent here. Security and privacy rules are in `SECURITY.md`.

Notes for Claude Code:

- Develop on a `claude/...` branch and open the pull request against `pre-retail/v0.1-foundation-20261124` unless Teemu names another base. Never merge, and never push to `main` or a release line yourself; Teemu merges.
- After opening a pull request, subscribe to its activity so Codex's review comments and CI results reach you. For each Codex comment: fix and push, or reply once in the thread with the reason. After pushing fixes, comment `@codex review` on the pull request (Codex does not re-review new pushes by itself). Do not resolve a thread you have not addressed. Stop pushing if Teemu says stop.
- Reply to Teemu in Finnish.
- You lead; Codex is your assistant (see "Who does what" in AGENTS.md). Hand Codex graphics (icons, illustrations, mockups) and well-defined subtasks by describing them in the pull request or issue, or by asking Teemu to start them in Codex, rather than drawing placeholder art yourself. Review Codex's own pull requests against AGENTS.md.
- Playwright configs use channel "chromium". In the cloud container, wrap the config with `launchOptions.executablePath` pointing at the preinstalled Chromium; the wrapper must sit in the repo root because webServer paths are relative.
- Attach 360/390 px phone screenshots (and a desktop one) to UI pull requests.
