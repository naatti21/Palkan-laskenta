---
name: ui-mockup
description: Turn a sketch, screenshot or description into a clickable HTML mockup of a Palkka screen at 320–390 px phone and 1280 px desktop before implementation.
---

# Making a Palkka UI mockup

Mockups are for deciding a design before implementation. They are not shipped.

1. Look at the current screen in `pre-retail/` and the screenshots in the issue or PR. Follow the AGENTS.md UI rule: the answer first, details collapsible, one headline chart in Laskuri, other charts in Analyysi. UI text is Finnish.
2. Put the mockup in `docs/design/<topic>/`: one self-contained `index.html` (inline CSS and JS, no CDN, no build step).
3. Use obviously synthetic money (for example 2 345,67 €), never numbers from a real payslip.
4. Show 320, 360 and 390 px phone widths and 1280 px desktop. Touch targets at least 44 px.
5. Save screenshots next to it: `phone-360.png`, `phone-390.png`, `desktop-1280.png` (each under 300 KB).
6. Open a PR from a `codex/...` branch against `pre-retail/v0.1-foundation-20261124`. In Finnish, describe the design choices and open questions, and note the sketch or prompt it came from. Claude arranges independent review and assigns implementation of the chosen design.
