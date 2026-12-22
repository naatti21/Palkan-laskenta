#!/usr/bin/env bash
# Installs the test browser on a GitHub runner. A package mirror that does not
# answer once stopped the whole job at its time limit before any test had run, so
# every attempt has a limit of its own and the next one starts from the beginning.
set -euo pipefail

if command -v sudo >/dev/null && [ -d /etc/apt/apt.conf.d ]; then
  printf 'Acquire::http::Timeout "15";\nAcquire::https::Timeout "15";\nAcquire::Retries "2";\n' |
    sudo tee /etc/apt/apt.conf.d/99-short-timeouts >/dev/null
fi

for attempt in 1 2 3; do
  if timeout --kill-after=10 200 npx playwright install --with-deps chromium; then exit 0; fi
  echo "Browser installation attempt ${attempt} failed or took too long."
  sudo pkill apt-get 2>/dev/null || true
done
exit 1
