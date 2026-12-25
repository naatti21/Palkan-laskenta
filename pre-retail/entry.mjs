import { installBank } from "./pre-retail/bank.mjs";
import { installBasePay } from "./pre-retail/base-pay-view.mjs";
import { installPayRows } from "./pre-retail/pay-rows-view.mjs";
import { origin, revision, version } from "./pre-retail-config.mjs";
import { installCompact } from "./beta-compact.mjs";
import { renderCalendar } from "./beta-ledger.mjs";
import { installNavigation } from "./pre-retail-navigation.mjs";
import { installForecastTopic } from "./pre-retail-forecast.mjs";
import { installUpdateNotice } from "./pre-retail/update.mjs";
import { installHome, installProductTools, prepareDemo } from "./pre-retail/home.mjs";

const error = document.getElementById("retailSystemError");
function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

async function start() {
  if (location.origin !== origin) {
    document.querySelector(".shell").replaceChildren(error);
    showError("Tämä versio on sidottu osoitteeseen " + origin + ".");
    return;
  }
  document.getElementById("retailVersion").textContent = `${version} · ${revision}`;
  document.getElementById("ledgerCalendar").addEventListener("ledger-render", event => renderCalendar(event.detail));
  installCompact();
  installHome();
  installForecastTopic();
  installPayRows();
  installBasePay();
  installBank();
  const startNavigation = installNavigation();
  const empty = document.getElementById("retailWelcome");
  document.addEventListener("compact-payments", ({detail}) => {
    empty.hidden = detail.records.length > 0;
    document.querySelector('[data-view="tracking"]').classList.toggle("retail-first-use", !empty.hidden);
  });
  // The shared PDF sheet has labelled controls and returns focus on Escape.
  // Keep keyboard focus inside the modal while it is open in this shell.
  document.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const dialog = document.getElementById("betaImportWorkspace");
    if (!dialog || dialog.hidden) return;
    const controls = [...dialog.querySelectorAll("button,input,select,summary,a[href]")]
      .filter(control => !control.disabled && control.tabIndex >= 0 && control.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });
  installUpdateNotice();
  await prepareDemo();
  await import("./app.js");
  // Never accept a tap or a file before the shared module binds its handlers.
  for (const control of document.querySelectorAll(".tabs [data-view-target], #pdfInput")) control.disabled = false;
  // Empty app: restore a backup straight from the welcome card. The result
  // shows in Asetukset, so switch there once a file is chosen.
  const welcomeRestore = document.getElementById("retailWelcomeRestore");
  const backupInput = document.getElementById("backupInput");
  welcomeRestore.disabled = false;
  welcomeRestore.addEventListener("click", () => backupInput.click());
  backupInput.addEventListener("change", () => {
    if (!empty.hidden) document.querySelector('.tabs [data-view-target="data"]')?.click();
  });
  installProductTools();
  startNavigation();
}

start().catch(() => showError("Sovelluksen käynnistys epäonnistui. Lataa sivu uudelleen."));
