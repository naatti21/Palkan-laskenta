import { origin, revision, version } from "./pre-retail-config.mjs";
import { installCompact } from "./beta-compact.mjs";
import { renderCalendar } from "./beta-ledger.mjs";
import { installNavigation } from "./pre-retail-navigation.mjs";
import { installForecastTopic } from "./pre-retail-forecast.mjs";

const error = document.getElementById("retailSystemError");
function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

async function start() {
  if (location.origin !== origin) {
    document.querySelector(".shell").replaceChildren(error);
    showError("Tämä testibuildi on sidottu paikalliseen osoitteeseen " + origin + ".");
    return;
  }
  document.getElementById("retailVersion").textContent = `${version} · ${revision}`;
  document.getElementById("ledgerCalendar").addEventListener("ledger-render", event => renderCalendar(event.detail));
  installCompact();
  installForecastTopic();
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
  await import("./app.js");
  // Never accept a tap or a file before the shared module binds its handlers.
  for (const control of document.querySelectorAll(".tabs [data-view-target], #pdfInput")) control.disabled = false;
  startNavigation();
}

start().catch(() => showError("Sovelluksen käynnistys epäonnistui. Lataa sivu uudelleen."));
