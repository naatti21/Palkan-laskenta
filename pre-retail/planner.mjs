// Module dependencies and the parsed planner DOM are ready before the frame load event.
import "./pre-retail-tax-reference-2027.mjs";
import "./ab-summary-v6.mjs";
import { taxReferenceForPlanningYear } from "./net-reference-2026.mjs";
import { weekendChart, chartCss } from "../../pre-retail-charts.mjs";

const COLORS = Object.freeze({A: "#87b8ff", B: "#cca4ff", C: "#ffe047", gross: "#fafafa"});
const KEYS = ["planYear", "weekends", "sat", "sun", "baseGross", "holiday", "bonus", "other", "raise",
  "raiseMonth", "weekendGross", "hourlyRate", "ktaRate", "limitA", "limitB", "rateA", "rateB",
  "extraA", "extraB", "otherDeductions"];
const byId = id => document.getElementById(id);

// One forecast for both the Laskuri headline chart and the Analyysi "Ennuste" topic.
export function plannerForecast() {
  const core = globalThis.PalkkaPlannerCore;
  if (!core) return null;
  const config = {
    ...Object.fromEntries(KEYS.map(key => [key, Number(byId(key)?.value)])),
    weekendMethod: byId("weekendMethod")?.value || "manual",
    rulesConfirmed: !!byId("rulesConfirmed")?.checked
  };
  let plan;
  try { plan = core.computePlan(config); } catch { return null; }
  const reference = taxReferenceForPlanningYear(config.planYear);
  const netC = gross => reference.netAt(gross)?.net ?? null;
  const series = plan.series.map((point, n) => {
    const previous = plan.series[n - 1];
    const c = netC(point.gross), cPrevious = previous ? netC(previous.gross) : null;
    return {
      n, gross: point.gross, netA: point.netA, netB: point.netB, netC: c,
      gainA: n ? point.gainA : null, gainB: n ? point.gainB : null,
      gainC: n && c !== null && cPrevious !== null ? c - cPrevious : null,
      diffAB: point.netA - point.netB
    };
  });
  const text = id => byId(id)?.textContent.trim() || "";
  return {
    year: config.planYear, referenceYear: reference.year, referenceBadge: reference.text?.badge || "", choice: config.weekends, series,
    limitA: config.limitA, limitB: config.limitB, crossA: plan.crossA, crossB: plan.crossB,
    notes: {next: text("nextImpact"), difference: text("netDifferenceSummary"), sensitivity: text("sensitivitySummary")}
  };
}

export const cLabel = forecast => "C · " + forecast.referenceYear + "-viite";

function installHeadline() {
  const style = document.createElement("style");
  style.textContent = chartCss + `
    .retail-headline h2{margin:0 0 2px}
    .retail-headline .hint{margin:6px 0 0}
    .retail-curves-moved{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
    .retail-curves-moved p{margin:0}
    .retail-curves-moved button{font:inherit;font-weight:650;color:#09090b;background:#9bc8ff;border:0;border-radius:10px;padding:9px 12px;cursor:pointer}
  `;
  document.head.append(style);

  const history = byId("history-title").closest("section");
  const card = document.createElement("section");
  card.className = "card retail-headline";
  card.setAttribute("aria-labelledby", "retailHeadlineTitle");
  card.innerHTML = `<h2 id="retailHeadlineTitle">Vuosinetto työviikonloppujen mukaan</h2>
    <p class="hint" id="retailHeadlineLead">Napauta tai liu'uta kuvaajaa nähdäksesi A:n, B:n ja C:n vuosinetot.</p>
    <div id="retailHeadlineChart"></div>
    <p class="hint" id="retailHeadlineSource"></p>`;
  history.before(card);

  // The detailed curves now live in Analyysi > Ennuste at full phone width.
  const curves = byId("curves-title").closest("section");
  curves.hidden = true;
  const moved = document.createElement("section");
  moved.className = "card retail-curves-moved";
  moved.innerHTML = `<p>Tulorajat, seuraavan viikonlopun lisänetto ja A − B -ero ovat Analyysin Ennuste-välilehdellä.</p>
    <button type="button" id="retailOpenForecast">Avaa Ennuste</button>`;
  curves.after(moved);
  byId("retailOpenForecast").addEventListener("click", () =>
    window.parent.postMessage({type: "palkka:retail:open-forecast"}, location.origin));

  const host = byId("retailHeadlineChart");
  let last = "";
  const draw = () => {
    const forecast = plannerForecast();
    const key = JSON.stringify(forecast);
    if (key === last) return;
    last = key;
    if (!forecast) {
      host.replaceChildren();
      host.textContent = "Täydennä arviot, niin kuvaaja piirtyy.";
      publish(null);
      return;
    }
    byId("retailHeadlineSource").textContent = "A ja B: omat verokorttisi ja ennakonpidätys. C: Veronmaksajien yleinen veroviite " +
      forecast.referenceYear + (forecast.referenceBadge ? " (" + forecast.referenceBadge + ")" : "") +
      (forecast.referenceYear === forecast.year ? "." : ", koska vuodelle " + forecast.year + " ei ole viitettä.");
    weekendChart(host, {
      title: "Vuosinetto työviikonloppujen mukaan " + forecast.year,
      series: forecast.series, choice: forecast.choice,
      lines: [
        {key: "netA", label: "A", color: COLORS.A},
        {key: "netB", label: "B", color: COLORS.B},
        {key: "netC", label: cLabel(forecast), color: COLORS.C, dashed: true}
      ],
      markers: [
        {n: forecast.crossA, label: "A raja", color: COLORS.A},
        {n: forecast.crossB, label: "B raja", color: COLORS.B}
      ].filter(marker => Number.isInteger(marker.n) && marker.n > 0)
    });
    publish(forecast);
  };
  // The planner re-renders its own result nodes after every input, history fill and restore.
  const results = byId("grossChart");
  new MutationObserver(draw).observe(results, {childList: true});
  document.addEventListener("input", () => queueMicrotask(draw));
  draw();
}

let current = null;
function publish(forecast) {
  current = forecast;
  if (window.parent !== window) {
    window.parent.postMessage({type: "palkka:retail:forecast", forecast}, location.origin);
  }
}
window.addEventListener("message", event => {
  if (event.origin === location.origin && event.source === window.parent &&
      event.data?.type === "palkka:retail:forecast-request") publish(current);
});

if (window.parent !== window) {
  document.documentElement.dataset.parentProduct = "Palkka";
  const history = byId("history-title").closest("section");
  const year = byId("planYear").closest(".field");
  const heading = byId("history-title").closest(".subtitle");
  const explanation = history.querySelector("p.muted");
  const intro = document.createElement("div");
  intro.className = "retail-planner-intro";
  heading.before(intro);
  intro.append(heading, year, explanation);
  explanation.textContent = "Palkkahistoria antaa ehdotuksia. Tarkista luvut ennen käyttämistä.";
  history.querySelector("label[for='historyInput']").hidden = true;
  heading.querySelector(".tag").hidden = true;
  document.querySelector(".shell > footer").textContent =
    "Laskurin arviot lasketaan laitteellasi. Tarkista vero- ja palkkatiedot alkuperäisistä lähteistä.";
  installHeadline();
  document.documentElement.dataset.retailPlanner = "ready";
}
