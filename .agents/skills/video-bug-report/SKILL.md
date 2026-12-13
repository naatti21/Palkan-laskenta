---
name: video-bug-report
description: Turn Teemu's screen recording or audio note of a Palkka problem into a GitHub issue with steps to reproduce, without exposing payslip data.
---

# Bug report from a recording

1. Watch the whole recording. Note the device, the address (Retail palkka-pre-retail.pages.dev or production), the view (Laskuri, Analyysi, ...) and the timestamps where the problem shows.
2. Find the code that is likely involved (`pre-retail/`, root modules such as `parser.js`, `model.js`, `beta-*.mjs`) and say which files you suspect. Do not fix it in the same step unless asked.
3. Open a GitHub issue in Finnish:
   - **Otsikko:** what goes wrong, in a few words.
   - **Laite, osoite ja näkymä**
   - **Toisto-ohjeet:** numbered steps, with synthetic numbers.
   - **Odotettu / todellinen tulos**
   - **Aikaleimat videossa**
   - **Epäillyt tiedostot**
   - Add the label `needs-phone-test` if it can only be confirmed on the phone.
4. **Privacy (SECURITY.md):** never copy real salary, tax card, employer, name or bank details from the recording into the issue, and never attach stills that show them. Replace them with synthetic values that reproduce the same problem.
