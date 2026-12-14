// Module dependencies and the parsed planner DOM are ready before the frame load event.
import "./pre-retail-tax-reference-2027.mjs";
import "./ab-summary-v6.mjs";
import { taxReferenceForPlanningYear } from "./net-reference-2026.mjs";
import { paycheckView } from "./pre-retail-paycheck.mjs";
import { prefillFromHistory } from "./pre-retail-prefill.mjs";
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
  const paychecks = Object.fromEntries(["A", "B"].map(card => [card, paycheckView({
    ...config, grossPerWeekend: plan.grossPerWeekend, hours: config.sat + config.sun,
    rate: config["rate" + card], extraRate: config["extra" + card]
  })]));
  return {
    paychecks, hours: config.sat + config.sun,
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
    .retail-curves-moved{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid #484a52}
    .retail-curves-moved p{margin:0}
    .retail-paycheck{margin-top:14px;padding-top:12px;border-top:1px solid #484a52}
    .retail-paycheck h3{margin:0 0 6px;font-size:1rem}
    .retail-paycheck table{width:100%;border-collapse:collapse;font-size:.86rem;font-variant-numeric:tabular-nums}
    .retail-paycheck th,.retail-paycheck td{padding:6px 4px;border-bottom:1px solid #34363d;text-align:right}
    .retail-paycheck th:first-child{text-align:left;font-weight:600}
    .retail-paycheck label{display:block;margin-top:10px;font-size:13px;font-weight:650;color:#d0dced}
    .retail-paycheck input{appearance:none;display:block;width:100%;max-width:220px;margin-top:5px;border-radius:11px;border:1px solid #585b64;background:#1b1c21;color:#fafafa;padding:10px 11px;font-size:16px}
    .retail-paycheck-verdict{margin:6px 0 0;font-size:.86rem}
    .retail-paycheck-verdict:empty{display:none}
    .retail-curves-moved button{font:inherit;font-weight:650;color:#09090b;background:#9bc8ff;border:0;border-radius:10px;padding:9px 12px;cursor:pointer}
  `;
  document.head.append(style);

  const history = byId("history-title").closest("section");
  const card = document.createElement("section");
  card.className = "card retail-headline";
  card.setAttribute("aria-labelledby", "retailHeadlineTitle");
  card.innerHTML = `<h2 id="retailHeadlineTitle">Vuosinetto työviikonloppujen mukaan</h2>
    <p class="hint" id="retailHeadlineLead">Napauta tai liu'uta kuvaajaa. Valitse omat työviikonloppusi A- ja B-korteista heti alta.</p>
    <div id="retailHeadlineChart"></div>
    <p class="hint" id="retailHeadlineSource"></p>
    <div class="retail-paycheck" id="retailPaycheck" hidden>
      <h3>Netto tilille</h3>
      <table><thead><tr><th scope="col"></th><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody></tbody></table>
      <p class="hint">Perustili ilman viikonloppuja, lomarahaa ja bonuksia. Ennakonpidätys, ei lopullinen vero. Raja = verokortin tuloraja.</p>
      <p class="retail-paycheck-verdict" id="retailBaseOver"></p>
      <label for="retailMinHour">Oma alaraja, netto €/h (valinnainen)</label>
      <input id="retailMinHour" type="number" inputmode="decimal" min="0" step="1">
      <p class="retail-paycheck-verdict" id="retailMinHourVerdict" aria-live="polite"></p>
    </div>`;
  history.before(card);

  // The detailed curves now live in Analyysi > Ennuste at full phone width.
  byId("curves-title").closest("section").hidden = true;
  const moved = document.createElement("div");
  moved.className = "retail-curves-moved";
  moved.innerHTML = `<p class="hint">Tulorajat, seuraavan viikonlopun lisänetto ja A − B -ero: Analyysi › Ennuste.</p>
    <button type="button" id="retailOpenForecast">Avaa Ennuste</button>`;
  card.append(moved);
  byId("retailOpenForecast").addEventListener("click", () =>
    window.parent.postMessage({type: "palkka:retail:open-forecast"}, location.origin));

  const host = byId("retailHeadlineChart");
  const money = (value, unit = " €") => Number.isFinite(value) ? Math.round(value).toLocaleString("fi-FI") + unit : "–";
  let shown = null;
  const paycheck = () => {
    const box = byId("retailPaycheck");
    box.hidden = !shown?.paychecks.A || !shown.paychecks.B ||
      !(shown.paychecks.A.annualBase > 0 && shown.paychecks.B.annualBase > 0);
    if (box.hidden) return;
    const {A, B} = shown.paychecks;
    box.querySelector("tbody").replaceChildren(...[
      ["Perustili / 2 vk", "base2w"], ["Perustili / kk", "baseMonth"],
      ["1 vkl lisää, alle rajan", "weekendWithin"], ["1 vkl lisää, yli rajan", "weekendOver"],
      ["€/h, alle rajan", "hourWithin", " €"], ["€/h, yli rajan", "hourOver", " €"]
    ].map(([label, key, unit]) => {
      const row = document.createElement("tr");
      const head = document.createElement("th");
      head.scope = "row";
      head.textContent = label;
      row.append(head, ...[A, B].map(card => {
        const cell = document.createElement("td");
        cell.textContent = money(card[key], unit);
        return cell;
      }));
      return row;
    }));
    const over = ["A", "B"].filter(card => shown.paychecks[card].annualBase > shown["limit" + card]);
    byId("retailBaseOver").textContent = over.length ? "Huom: pelkkä peruspalkka ylittää tulorajan (" + over.join(" ja ") +
      "). Loppuvuoden tilit ovat silloin pienempiä kuin perustili." : "";
    const floor = byId("retailMinHour").value === "" ? NaN : Number(byId("retailMinHour").value);
    byId("retailMinHourVerdict").textContent = !(floor >= 0) || !(shown.hours > 0) ? "" :
      ["A", "B"].map(card => {
        const view = shown.paychecks[card];
        return card + ": " + (view.hourWithin < floor ? "jää alle rajasi jo ennen tulorajaa"
          : view.hourOver < floor ? "ylittää rajasi vain tulorajaan asti" : "ylittää rajasi myös tulorajan jälkeen");
      }).join(" · ") + ".";
  };
  byId("retailMinHour").addEventListener("input", paycheck);
  let last = "";
  const draw = () => {
    const forecast = plannerForecast();
    const key = JSON.stringify(forecast);
    if (key === last) return;
    last = key;
    shown = forecast;
    paycheck();
    // Nothing to draw until the year has a gross income: a flat 0 € chart only confuses.
    if (!forecast || !forecast.series.some(point => point.gross > 0)) {
      host.replaceChildren();
      const hint = document.createElement("p");
      hint.className = "status";
      hint.textContent = "Kuvaaja piirtyy, kun vaiheessa 2 on perusansio tai palkkahistoria on tuotu.";
      host.append(hint);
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

// One path for a first-time user: answer first, then the inputs in the order
// they build the answer (year and history → gross → weekend hours → tax cards
// → optional goal), with reference tables collapsed at the end.
// Moves existing nodes only, so every ID and binding stays as it was.
function installFlow() {
  const section = id => byId(id)?.closest("section");
  const headline = document.querySelector(".retail-headline");
  const summary = byId("betaAnnualABSummary");
  const steps = [
    [section("history-title"), "history-title", "1. Vuosi ja palkkahistoria"],
    [section("income-title"), "income-title", "2. Mistä vuosibrutto muodostuu?"],
    [section("weekends-title"), "weekends-title", "3. Työviikonlopun tunnit"],
    [section("tax-title"), "tax-title", "4. Verokortit A ja B"],
    [byId("betaCGoalSection"), "betaCGoalHeading", "5. Nettotavoite · C (valinnainen)"]
  ];
  const reference = byId("betaNetReference2026"), advanced = byId("plannerAdvanced");
  if (!headline || !summary || !reference || !advanced || steps.some(([node]) => !node)) return;
  let previous = headline;
  previous.after(summary);
  previous = summary;
  const label = document.createElement("p");
  label.className = "retail-step-label";
  label.textContent = "Lähtötiedot";
  previous.after(label);
  previous = label;
  for (const [node, id, title] of steps) {
    previous.after(node);
    previous = node;
    byId(id).textContent = title;
  }
  // The pay-line (KTA) estimate is an optional refinement of step 2's 16 h value.
  const kta = byId("weekendPayDetails");
  if (kta) {
    const disclosure = document.createElement("details");
    disclosure.className = "retail-kta";
    disclosure.id = "retailKtaDetails";
    disclosure.innerHTML = "<summary>Tarkempi viikonloppuarvio palkkalajeista (KTA, valinnainen)</summary>";
    kta.before(disclosure);
    disclosure.append(kta);
    byId("betaKtaHeading").hidden = true;
    if (byId("weekendMethod")?.value === "paylines") disclosure.open = true;
  }
  // The history breakdown is reference material; its suggestions are applied by the buttons below it.
  const evidence = document.querySelector(".history-evidence");
  if (evidence && !evidence.querySelector(":scope > summary")) {
    const disclosure = document.createElement("details");
    disclosure.className = "retail-kta retail-evidence";
    disclosure.id = "retailEvidenceDetails";
    const heading = evidence.querySelector("h3,h4,strong");
    disclosure.innerHTML = "<summary></summary>";
    disclosure.firstChild.textContent = heading?.textContent.trim() || "Palkkahistorian erittely";
    if (heading) heading.hidden = true;
    evidence.before(disclosure);
    disclosure.append(evidence);
  }
  const more = document.createElement("details");
  more.className = "card retail-more";
  more.id = "retailMore";
  more.innerHTML = `<summary>Tarkemmat tulokset, taulukot ja veroprogressio</summary>`;
  previous.after(more);
  more.append(reference, advanced);
  // The curves section is hidden; keep its ±0/1/2 sensitivity control reachable.
  const sensitivity = byId("sensitivityPanel");
  if (sensitivity) more.append(sensitivity);
  byId("plannerAdvancedTitle").hidden = true;
  for (const [id, title] of [["results-title", "Mitä näistä jää?"], ["sample-title", "Vertailupisteet"]]) {
    if (byId(id)) byId(id).textContent = title;
  }
  // The summary's quick links point at the renumbered steps.
  const style = document.createElement("style");
  style.textContent = `
    .retail-step-label{margin:22px 4px 0;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#c5c6cb}
    .retail-more{padding:0!important}
    .retail-more>summary{padding:15px 17px;font-size:16px;font-weight:700;color:#fafafa;list-style-position:inside}
    .retail-more[open]>summary{border-bottom:1px solid #484a52}
    .retail-more>:not(summary){margin:12px!important}
    .retail-more .card{box-shadow:none}
    .retail-kta{margin-top:14px;border:1px solid #484a52;border-radius:12px;padding:0}
    .retail-kta>summary{padding:12px 14px;font-weight:700;color:#fafafa}
    .retail-kta>section{margin:0!important;border:0!important;border-top:1px solid #484a52!important;border-radius:0 0 12px 12px!important}
  `;
  document.head.append(style);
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

// Fill tax card A and the 16 h weekend gross from payslips as well. Only
// fields the user has not changed are written: a field is ours while it still
// holds the template default or the value we last wrote.
function installPrefill() {
  const written = new Map();
  const untouched = id => {
    const node = byId(id);
    return !!node && (written.has(id) ? written.get(id) === node.value : node.value === node.defaultValue);
  };
  const note = document.createElement("p");
  note.className = "hint retail-prefill";
  note.id = "retailPrefillNote";
  note.hidden = true;
  byId("historyStatus").after(note);
  // Step 4 says which card A came from, next to the fields themselves.
  const cardNote = document.createElement("p");
  cardNote.className = "hint retail-prefill";
  cardNote.id = "retailCardNote";
  cardNote.hidden = true;
  byId("limitA").closest(".grid").before(cardNote);
  const weekendHint = byId("historyPreview")?.querySelector(":scope > p.hint");
  const weekendHintText = weekendHint?.textContent;
  const GROUPS = [["limitA", "rateA", "extraA"], ["weekendGross"]];
  const write = (id, value) => {
    const node = byId(id);
    // An unchanged value fires no input event, so an OmaVero confirmation stays checked.
    if (node.value === String(value)) return;
    node.value = String(value);
    node.dispatchEvent(new Event("input", {bubbles: true}));
  };
  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== window.parent ||
        event.data?.type !== "palkka:planner:prefill") return;
    // An empty or unusable history removes what we filled from it.
    let groups = [];
    if (event.data.backup?.records?.length) {
      try {
        const history = globalThis.PalkkaPlannerHistory.historySuggestions(event.data.backup, Number(byId("regularHours").value));
        groups = prefillFromHistory(history, globalThis.PalkkaPlannerCore?.weekendPaylineEstimate);
      } catch { groups = []; }
    }
    const shown = [];
    for (const ids of GROUPS) {
      const group = groups.find(item => item.ids[0] === ids[0]);
      if (group) {
        // A group (the whole tax card, or the weekend gross) is filled only if all of its fields are untouched.
        if (!ids.every(untouched)) continue;
        for (const id of ids) {
          if (id in group.fields) { write(id, group.fields[id]); written.set(id, byId(id).value); }
          else if (written.has(id)) { write(id, byId(id).defaultValue); written.delete(id); }
        }
        shown.push(group.note);
      } else {
        // The history no longer supports it: restore defaults in fields that still hold our value.
        for (const id of ids) {
          if (written.has(id) && written.get(id) === byId(id).value) write(id, byId(id).defaultValue);
          written.delete(id);
        }
      }
    }
    note.hidden = !shown.length;
    const cardShown = shown.some(text => text.startsWith("verokortti"));
    const weekendShown = shown.some(text => text.startsWith("16 h"));
    cardNote.hidden = !cardShown;
    cardNote.textContent = cardShown ? "A on täytetty " + shown.find(text => text.startsWith("verokortti")).slice("verokortti A ".length) +
      ". B on oma vertailukorttisi." : "";
    if (weekendHint) weekendHint.textContent = weekendShown
      ? "Bonuksia ei lisätä automaattisesti suunnitteluvuoteen. Viikonlopun brutto on täytetty arviona tuntipalkasta ja KTA:sta: tarkista se omista viikonloppulaskelmistasi."
      : weekendHintText;
    note.textContent = shown.length ? "Täytetty myös palkkalaskelmista: " + shown.join(" ja ") + "." +
      (cardShown ? " Laskelman verokortti on sen hetken kortti, ei välttämättä suunnitteluvuoden: tarkista se OmaVerosta." : "") +
      " Kaikkia lukuja voi muuttaa." : "";
  });
}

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
  installFlow();
  installPrefill();
  document.documentElement.dataset.retailPlanner = "ready";
}
