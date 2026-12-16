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
    <p class="hint" id="retailHeadlineLead">Kuvaaja vertaa A:ta, B:tä ja C:tä samalla viikonloppumäärällä. Valitse A:n ja B:n omat määrät vaiheessa 3.</p>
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
    const forecast = byId("validation").classList.contains("error") ? null : plannerForecast();
    const key = JSON.stringify(forecast ?? byId("validation").textContent);
    if (key === last) return;
    last = key;
    shown = forecast;
    paycheck();
    // Nothing to draw until the year has a gross income: a flat 0 € chart only confuses.
    if (!forecast || !forecast.series.some(point => point.gross > 0)) {
      host.replaceChildren();
      const hint = document.createElement("p");
      hint.className = "status";
      byId("retailHeadlineSource").textContent = "";
      hint.textContent = forecast ? "Kuvaaja piirtyy, kun lisäät ansiot vaiheessa 2." : byId("validation").textContent;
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

// Keep links in the embedded document. Move focus as well as the viewport,
// without adding history entries or opening the keyboard on a phone.
function jumpButton(target, text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "retail-jump";
  button.textContent = text;
  button.setAttribute("aria-controls", target.id);
  button.addEventListener("click", () => {
    target.tabIndex = -1;
    target.focus({preventScroll: true});
    target.scrollIntoView({block: "start"});
  });
  return button;
}

function installWeekendChoice() {
  const method = byId("weekendMethod");
  const kta = byId("weekendPayDetails");
  const manual = byId("manualWeekendField");
  const choices = document.createElement("fieldset");
  choices.className = "retail-method";
  choices.innerHTML = `<legend>Viikonlopun brutto</legend>
    <label><input type="radio" name="retailMethod" value="manual">16 h summa</label>
    <label><input type="radio" name="retailMethod" value="paylines">Tunnit ja KTA</label>`;
  manual.before(choices);
  manual.querySelector('label[for="weekendGross"]').textContent = "16 tunnin viikonlopun brutto (€)";
  // Keep the original planner control as the single source, including history fills.
  method.closest(".field").hidden = true;
  choices.addEventListener("change", event => {
    method.value = event.target.value;
    method.dispatchEvent(new Event("change", {bubbles: true}));
  });
  byId("betaKtaHeading").textContent = "Keskituntiansio (KTA) ja korvaukset";
  kta.querySelector("p.hint").textContent =
    "Käytä näitä tietoja, jos valitsit Tunnit ja KTA tai haluat hyväksyä 16 tunnin ehdotuksen. Tarkista korvaukset työehtosopimuksestasi.";
  kta.querySelector('label[for="hourlyRate"]').textContent = "Perustuntipalkka (€/h)";
  kta.querySelector('label[for="ktaRate"]').textContent = "KTA (€/h)";
  for (const id of ["hourlyRate", "ktaRate"]) byId(id).placeholder = "€/h";
  const message = document.createElement("p");
  message.className = "retail-check";
  message.setAttribute("role", "status");
  byId("rulesConfirmed").closest("label").after(message);
  return () => {
    const pay = method.value === "paylines";
    for (const radio of choices.querySelectorAll("input")) radio.checked = radio.value === method.value;
    // The core may return early on invalid input. Keep the chosen method editable.
    const gross = byId("weekendGross").validity;
    manual.hidden = pay && !gross.rangeOverflow && !gross.rangeUnderflow;
    const issue = !pay ? "" : !["hourlyRate","ktaRate"].every(id => byId(id).valueAsNumber > 0 && !byId(id).validity.rangeOverflow)
      ? "Täytä tuntipalkka ja KTA." : !byId("rulesConfirmed").checked ? "Vahvista korvaussäännöt." : "";
    if (message.textContent !== issue) message.textContent = issue;
    return issue;
  };
}

function installFlow() {
  const section = id => byId(id).closest("section");
  const headline = document.querySelector(".retail-headline");
  const summary = byId("betaAnnualABSummary");
  const steps = [
    ["history-title", "Vuosi ja palkkahistoria", "Vuosi ja historia"],
    ["income-title", "Ansiot ja viikonlopun brutto", "Ansiot ja KTA"],
    ["weekends-title", "Työviikonloput A ja B", "Viikonloput"],
    ["tax-title", "Verokortit A ja B", "Verokortit"],
    ["betaCGoalHeading", "Nettotavoite C (valinnainen)", "Nettotavoite C"]
  ];
  const guide = document.createElement("nav");
  guide.id = "retailSteps";
  guide.setAttribute("aria-labelledby", "retailStepsTitle");
  guide.innerHTML = '<h2 id="retailStepsTitle">Laskurin vaiheet</h2>';
  const answer = document.createElement("div");
  answer.className = "retail-answer";
  answer.innerHTML = '<span>Arvioitu vuosinetto</span><strong></strong><strong></strong>';
  guide.prepend(answer);
  headline.before(guide);
  headline.after(summary);
  summary.querySelector("nav")?.remove();
  byId("betaABHeading").textContent = "Vuosiansio verokorteilla A ja B";
  const label = document.createElement("p");
  label.className = "retail-step-label";
  label.textContent = "Lähtötiedot";
  summary.after(label);
  let previous = label;
  const states = steps.map(([id, title, short], index) => {
    const heading = byId(id);
    const node = section(id);
    previous.after(node);
    previous = node;
    heading.textContent = (index + 1) + ". " + title;
    const button = jumpButton(heading, "");
    const name = document.createElement("span");
    name.textContent = (index + 1) + ". " + short;
    const status = document.createElement("span");
    button.append(name, status);
    guide.append(button);
    return status;
  });

  // One set of actual A/B controls, together with the hours that govern both.
  const weekends = section("weekends-title");
  const counts = document.createElement("div");
  counts.className = "grid two retail-counts";
  for (const card of ["A","B"]) {
    const field = byId("betaWeekends" + card).closest("label");
    field.firstChild.textContent = card + " · viikonloppuja vuodessa";
    counts.append(field);
  }
  const hint = weekends.querySelector(".hint");
  const countWarning = document.createElement("p");
  countWarning.className = "retail-check";
  countWarning.setAttribute("role", "status");
  hint.after(countWarning);
  weekends.querySelector(".subtitle .tag")?.remove(); // Range is next to the counts.
  hint.before(counts);
  hint.textContent = "Tunnit ovat samat molemmille korteille. Valitse kummallekin 0–52 viikonloppua.";
  section("income-title").querySelector("p.muted").textContent =
    "Anna vuoden perusansiot ilman viikonlopputöitä ja alla erikseen lisättäviä tuloja.";
  const updateMethod = installWeekendChoice();

  // All controls and explanations stay in the document flow. Only the 53-row
  // reference table retains its own show/hide button.
  const more = document.createElement("section");
  more.id = "retailMore";
  more.innerHTML = '<h2 id="retailMoreTitle">Tarkemmat tulokset ja veroprogressio</h2>';
  previous.after(more);
  more.append(byId("betaNetReference2026"), byId("plannerAdvanced"), byId("sensitivityPanel"));
  byId("plannerAdvancedTitle").hidden = true;
  byId("results-title").textContent = "Mitä näistä jää?";
  byId("sample-title").textContent = "Vertailupisteet";
  const jumpBar = (node, targets) => {
    const bar = document.createElement("div");
    bar.className = "retail-jumps";
    for (const [id, text] of targets) bar.append(jumpButton(byId(id), text));
    node.append(bar);
  };
  jumpBar(guide, [["betaABHeading", "A/B-tulokset"], ["betaProgressTitle", "Veroprogressio"]]);
  jumpBar(summary, [["weekends-title", "Muuta viikonloppuja"], ["retailSteps", "Vaiheet"]]);
  steps.forEach(([id], index) => {
    const next = steps[index + 1];
    const actions = [["retailSteps", "Vaiheet"]];
    if (index >= 3) actions.push(["betaABHeading", "A/B-tulokset"]);
    if (next) actions.push([next[0], next[2] + " →"]);
    jumpBar(section(id), actions);
  });
  jumpBar(more, [["retailSteps", "Takaisin vaiheisiin"]]);

  const output = summary.querySelector(".beta-ab-cards");
  const unavailable = document.createElement("p");
  unavailable.className = "hint";
  output.before(unavailable);
  const values = ["A","B"].map(card => byId("betaABYear" + card));
  function update() {
    const ktaIssue = updateMethod();
    const [year, income, time, tax, goal] = states;
    const status = (node, value, warn = false) => {
      node.textContent = value;
      node.classList.toggle("retail-attention", warn);
    };
    const number = id => byId(id).valueAsNumber;
    const yearValid = byId("planYear").value && byId("planYear").validity.valid;
    status(year, yearValid ? byId("planYear").value : "Tarkista vuosi", !yearValid);
    const a = number("betaWeekendsA"), b = number("betaWeekendsB");
    const countsOk = [a,b].every(n => Number.isInteger(n) && n >= 0 && n <= 52);
    const needsGross = (a > 0 || b > 0) && byId("weekendMethod").value === "manual" && !(number("weekendGross") > 0);
    const issue = ktaIssue || (needsGross ? "Anna 16 h brutto" : !(number("baseGross") > 0) ? "Tarkista perusansio" : "");
    status(income, issue || (byId("weekendMethod").value === "manual" ? "16 h summa" : "KTA käytössä"), !!issue);
    const hours = number("sat") + number("sun");
    const hoursOk = Number.isFinite(hours) && (hours > 0 || (a === 0 && b === 0)) &&
      ["sat", "sun"].every(id => number(id) >= 0 && number(id) <= 24);
    status(time, !countsOk ? "Valitse 0–52" : !hoursOk ? "Tarkista tunnit" : "A " + a + " · B " + b, !countsOk || !hoursOk);
    const countIssue = !countsOk ? "Anna molemmille kokonaisluku väliltä 0–52." :
      !hoursOk ? "Tarkista lauantain ja sunnuntain tunnit." :
      needsGross ? "Anna vaiheessa 2 viikonlopun brutto tai valitse Tunnit ja KTA." : "";
    if (countWarning.textContent !== countIssue) countWarning.textContent = countIssue;
    const missing = ["A","B"].filter(card => !byId("rateConfirmed" + card).checked);
    status(tax, missing.length ? "Tarkista " + missing.join(" ja ") : "Tarkistettu OmaVerosta", !!missing.length);
    status(goal, byId("betaCTarget").value ? byId("betaCTarget").value + " €/kk" : "Valinnainen");

    // Reuse the formatted results. Suppress stale values and the template's
    // "0 € vs 0 €" verdict before any income has been supplied.
    const empty = !["baseGross","holiday","bonus","other"].some(id => number(id) > 0) && !a && !b;
    const invalid = byId("validation").classList.contains("error");
    const ready = !invalid && !empty && !countIssue && values.every(value => value.textContent.includes("€"));
    byId("weekendBreakdown").hidden = invalid;
    answer.hidden = !ready;
    output.hidden = invalid || empty || !!countIssue;
    byId("betaABDifference").hidden = output.hidden;
    unavailable.hidden = !output.hidden;
    unavailable.textContent = invalid ? byId("validation").textContent : countIssue || "Täytä ansiot vaiheessa 2, niin näet vertailun.";
    answer.querySelectorAll("strong").forEach((node, i) => {
      node.textContent = ready ? (i ? "B " : "A ") + values[i].textContent : "";
    });
  }
  document.addEventListener("input", update);
  document.addEventListener("change", update);
  // History can also write fields directly and render without a user event.
  const observer = new MutationObserver(update);
  for (const node of [byId("validation"), ...values]) observer.observe(node, {childList:true});
  update();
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
