# CLAUDE.md

Read `AGENTS.md` first: it holds the shared rules, branches, tests and review guidelines for every agent here. Security and privacy rules are in `SECURITY.md`.

Notes for Claude Code:

- Develop on a `claude/...` branch and open the pull request against `pre-retail/v0.1-foundation-20261124` unless Teemu names another base. Never merge, and never push to `main` or a release line yourself; Teemu merges.
- After opening a pull request, subscribe to its activity so Codex's review comments and CI results reach you. For each Codex comment: fix and push, or reply once in the thread with the reason. Do not resolve a thread you have not addressed. Stop pushing if Teemu says stop.
- Reply to Teemu in Finnish.
- Graphics (icons, illustrations, mockups) are Codex's job (see "Who does what" in AGENTS.md). When a change needs a new image, say so in the pull request or ask Teemu to have Codex make it, rather than drawing placeholder art yourself.
- Playwright configs use channel "chromium". In the cloud container, wrap the config with `launchOptions.executablePath` pointing at the preinstalled Chromium; the wrapper must sit in the repo root because webServer paths are relative.
- Attach 360/390 px phone screenshots (and a desktop one) to UI pull requests.
