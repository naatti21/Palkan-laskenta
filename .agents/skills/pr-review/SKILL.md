---
name: pr-review
description: Review a pull request in the Palkka app against AGENTS.md and SECURITY.md (money, tax data, data loss, privacy, phone layout). Use for every PR review.
---

# Reviewing a Palkka pull request

1. Read `AGENTS.md` ("Review guidelines", "Branches and deploys", "UI rule: every surface") and `SECURITY.md`. They decide what is P1 and P2.
2. Check the target: feature and fix PRs go into `pre-retail/v0.1-foundation-20261124`. A PR into `main` is production and needs Teemu's go; flag it as P1 if he did not ask for it.
3. Read the PR description and the whole diff. Check that it says what changed, why, how it was tested and which widths (320, 360, 390, 1280 px) were checked.
4. Run the checks the diff touches: `npm ci`, `node --test tests/*.test.mjs`, `npm run test:pre-retail`. For money or tax changes, check that tests cover small, medium and large incomes and the bracket edges, and that the clock is pinned.
5. Write each finding as an inline comment marked **P1** or **P2**, in Finnish. When the fix is a few lines and you are sure it is complete, add a GitHub suggestion block:

   ````
   ```suggestion
   corrected line(s)
   ```
   ````

6. If the change can only be confirmed on Teemu's phone (install, offline, PDF import, IndexedDB migration), add the label `needs-phone-test` and list what he should check on Retail.
7. Do not comment on style the surrounding code already uses. Reviewers do not approve or merge. Follow the merge and release gates in `AGENTS.md`.
