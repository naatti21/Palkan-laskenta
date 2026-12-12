# SECURITY.md: security and privacy review rules

Payslips are personal data. Reviewers: flag any of these as P1.

- **No real payslips or personal data in the repository.** No real PDFs, backups, names, personal identity codes (henkilötunnus), addresses, bank accounts or employer names in code, fixtures, tests, logs, CI artifacts or screenshots. Fixtures are synthetic or fully de-identified, keeping only the lines the parser needs.
- **Data stays on the device.** Payslips are read in the browser. No network calls that send payslip data, parsed values or learning profiles anywhere. New third-party scripts, analytics or CDNs need Teemu's explicit approval.
- **What may be stored.** The persistent model and backups must not store the payee's name, identity code, address, bank account, employer name, the original PDF, its file name or the full extracted text. Learning stores only the defined neutral structure signals and SHA-256 hashes of context, never the value itself.
- **No code execution from data.** Parsed PDF text and imported backups are rendered as text (`textContent`), never put into `innerHTML` unescaped or run through `eval` or `new Function`. Backup import validates structure and size and fails closed.
- **Isolation of builds.** Staging, Beta and Pre-retail keep their own origins, cache prefixes and origin checks so they cannot touch production data.
- **Workflows.** GitHub Actions keep least-privilege `permissions:`; deploy tokens only in secrets, never in logs; no `pull_request_target` running untrusted code.
