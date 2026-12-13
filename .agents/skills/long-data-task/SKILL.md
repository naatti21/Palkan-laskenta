---
name: long-data-task
description: Run a long delegated data task for Palkka, such as the yearly tax reference update, in Codex persistent mode with sources and resumable progress.
---

# Long data task

Use this for work Claude or Teemu hands over that takes hours, above all the yearly tax reference update.

1. Follow `docs/tax-reference-yearly-update.md` step by step.
2. Write the plan and a checklist to `docs/tasks/<task>/PROGRESS.md` first, and update it as you go so the task can be resumed after an interruption.
3. Every value needs an official source (Vero.fi, Finlex, the employer or pension contribution decision) with its URL and date. Label preliminary values as preliminary, in the data and in the UI. Never guess or extrapolate a value; AGENTS.md treats invented tax data as P1.
4. Add tests for small, medium and large incomes and the bracket edges, with the clock pinned.
5. Open the PR from a `codex/...` branch against `pre-retail/v0.1-foundation-20261124`, in Finnish, listing the sources and what is still preliminary.
