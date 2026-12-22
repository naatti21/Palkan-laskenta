import { weekendChart, chartCss } from "./pre-retail-charts.mjs";
import { weekendsForNet } from "./pre-retail-target.mjs";

const COLORS = Object.freeze({A: "#87b8ff", B: "#cca4ff", C: "#ffe047", gross: "#fafafa"});
const euro = value => Math.round(value).toLocaleString("fi-FI") + " €";
const signed = value => (value >= 0 ? "+" : "−") + euro(Math.abs(value));

/**
 * Analyysi > Ennuste: the planner's detailed curves at full phone width.
 * The planner frame owns the inputs and posts one forecast; this view only draws it.
 */
export function installForecastTopic() {
  const nav = document.getElementById("betaAnalysisTopics");
  const frame = document.getElementById("plannerFrame");
  if (!nav || !frame || document.getElementById("beta-topic-forecast")) return;

  const style = document.createElement("style");
  style.textContent = chartCss + `
    #betaAnalysisTopics{grid-template-columns:repeat(5,minmax(0,1fr))!important}
    .retail-forecast h3{margin:0 0 4px;font-size:1rem}
    .retail-forecast .card>p{margin:4px 0 0;color:#c5c6cb;font-size:.84rem}
    .retail-forecast-note{margin:8px 0 0;padding:9px 11px;border:1px solid #484a52;border-radius:10px;background:#222328;font-size:.84rem;color:#fafafa}
    .retail-forecast-note:empty{display:none}
    .retail-target label{display:block;margin-top:10px;font-size:.84rem}
    .retail-target input{display:block;width:100%;box-sizing:border-box;margin-top:4px}
    .retail-target-rows{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
    .retail-target-rows div{padding:9px 11px;border:1px solid #484a52;border-radius:10px;background:#222328}
    .retail-target-rows strong{display:block;font-size:1.05rem}
    .retail-target-rows:empty{display:none}
  `;
  document.head.append(style);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "beta-topic-button";
  button.dataset.topic = "forecast";
  button.textContent = "Ennuste";
  button.setAttribute("aria-controls", "beta-topic-forecast");
  button.setAttribute("aria-pressed", "false");
  nav.append(button);

  const pane = document.createElement("div");
  pane.id = "beta-topic-forecast";
  pane.className = "beta-topic-pane retail-forecast";
  pane.setAttribute("role", "region");
  pane.setAttribute("aria-label", "Ennuste");
  pane.hidden = true;
  pane.innerHTML = `
    <section class="card"><h3 id="retailForecastTitle">Ennuste työviikonloppujen mukaan</h3>
      <p id="retailForecastEmpty">Avaa Laskuri ja täydennä arviot, niin ennuste piirtyy tähän.</p></section>
    <section class="card retail-target" data-forecast-card><h3>Montako viikonloppua tavoitteeseen?</h3>
      <p>Anna vuoden nettotavoite, niin näet, montako työviikonloppua A ja B vaativat. Arvio perustuu ennakonpidätykseen, ei lopulliseen veroon.</p>
      <label>Vuoden nettotavoite (€)
        <input id="retailTarget" type="number" inputmode="decimal" min="0" step="100" placeholder="esim. 50000" /></label>
      <div class="retail-target-rows" id="retailTargetRows" aria-live="polite"></div>
      <p class="retail-forecast-note" id="retailTargetNote"></p></section>
    <section class="card" data-forecast-card><h3>Seuraavan viikonlopun lisänetto</h3>
      <p>Paljonko yksi viikonloppu lisää vielä vuosinettoa. Pudotus kertoo, missä tuloraja ylittyy.</p>
      <div id="retailForecastGain"></div><p class="retail-forecast-note" id="retailForecastGainNote"></p></section>
    <section class="card" data-forecast-card><h3>Kumulatiivinen nettoero A − B</h3>
      <p>Yli nollan A jättää enemmän käteen, alle nollan B.</p>
      <div id="retailForecastDiff"></div><p class="retail-forecast-note" id="retailForecastDiffNote"></p>
      <p class="retail-forecast-note" id="retailForecastSensitivity"></p></section>
    <section class="card" data-forecast-card><h3>Vuoden brutto ja tulorajat</h3>
      <p>Pystyviivat näyttävät, millä viikonlopulla A:n ja B:n tuloraja ylittyy.</p>
      <div id="retailForecastGross"></div></section>`;
  const panes = [...document.querySelectorAll(".beta-topic-pane")];
  panes.at(-1).after(pane);

  // The shared topic switcher only knows its own four panes.
  nav.addEventListener("click", event => {
    const target = event.target.closest("button[data-topic]");
    if (!target) return;
    const mine = target === button;
    button.classList.toggle("active", mine);
    button.setAttribute("aria-pressed", String(mine));
    pane.hidden = !mine;
    if (!mine) return;
    for (const other of nav.querySelectorAll("button[data-topic]:not([data-topic=forecast])")) {
      other.classList.remove("active");
      other.setAttribute("aria-pressed", "false");
    }
    for (const other of document.querySelectorAll(".beta-topic-pane")) if (other !== pane) other.hidden = true;
    nav.scrollIntoView({block: "start", behavior: "instant"});
    request();
    draw();
  });

  let forecast = null;
  const weekends = n => n === 1 ? "1 viikonloppu" : n + " viikonloppua";
  function drawTarget() {
    const target = Number(document.getElementById("retailTarget").value);
    const need = forecast ? weekendsForNet(forecast.series, target) : null;
    const rows = document.getElementById("retailTargetRows");
    const note = document.getElementById("retailTargetNote");
    rows.replaceChildren(...(need ? ["A", "B"].map(card => {
      const row = document.createElement("div"), value = document.createElement("strong");
      value.textContent = need[card] === null ? "Ei täyty" : weekends(need[card]);
      row.append("Kortti " + card, value);
      return row;
    }) : []));
    if (!need) { note.textContent = ""; return; }
    const parts = [`Keskimäärin ${euro(target / 12)} / kk.`];
    if (need.A === null && need.B === null) parts.push("Tavoite ei täyty 52 viikonlopullakaan.");
    else if (need.A === null || need.B === null) parts.push(`Vain kortti ${need.A === null ? "B" : "A"} yltää tavoitteeseen.`);
    else if (need.A === need.B) parts.push("Kortit vaativat saman määrän.");
    else parts.push(`Kortilla ${need.A < need.B ? "A" : "B"} jää ${weekends(Math.abs(need.A - need.B))} enemmän vapaaksi.`);
    note.textContent = parts.join(" ");
  }
  pane.querySelector("#retailTarget").addEventListener("input", drawTarget);
  function draw() {
    const ready = !!forecast;
    document.getElementById("retailForecastEmpty").hidden = ready;
    for (const card of pane.querySelectorAll("[data-forecast-card]")) card.hidden = !ready;
    if (!ready || pane.hidden) return;
    drawTarget();
    document.getElementById("retailForecastTitle").textContent = `Ennuste ${forecast.year} työviikonloppujen mukaan`;
    const markers = [
      {n: forecast.crossA, label: "A raja", color: COLORS.A},
      {n: forecast.crossB, label: "B raja", color: COLORS.B}
    ].filter(marker => Number.isInteger(marker.n) && marker.n > 0);
    weekendChart(document.getElementById("retailForecastGain"), {
      title: "Seuraavan viikonlopun lisänetto", series: forecast.series.filter(point => point.n > 0),
      choice: Math.max(1, forecast.choice), markers, zeroLine: true,
      lines: [
        {key: "gainA", label: "A", color: COLORS.A},
        {key: "gainB", label: "B", color: COLORS.B},
        {key: "gainC", label: "C · " + forecast.referenceYear + "-viite" +
          (forecast.referenceBadge ? " (" + forecast.referenceBadge + ")" : ""), color: COLORS.C, dashed: true}
      ],
      describe: point => `${point.n}. viikonloppu lisää: A ${euro(point.gainA)} · B ${euro(point.gainB)}` +
        (Number.isFinite(point.gainC) ? ` · C ${euro(point.gainC)}` : "")
    });
    weekendChart(document.getElementById("retailForecastDiff"), {
      title: "Kumulatiivinen nettoero A miinus B", series: forecast.series, choice: forecast.choice,
      zeroLine: true, markers,
      lines: [{key: "diffAB", label: "A − B", color: "#70e0a1"}],
      describe: point => `${point.n} työviikonloppua: A − B ${signed(point.diffAB)}` +
        (point.diffAB === 0 ? "" : point.diffAB > 0 ? " (A parempi)" : " (B parempi)")
    });
    weekendChart(document.getElementById("retailForecastGross"), {
      title: "Vuoden brutto ja tulorajat", series: forecast.series.map(point => ({
        ...point, limitA: forecast.limitA, limitB: forecast.limitB
      })), choice: forecast.choice, markers,
      lines: [
        {key: "gross", label: "Vuoden brutto", color: COLORS.gross},
        {key: "limitA", label: "A tuloraja", color: COLORS.A, dashed: true},
        {key: "limitB", label: "B tuloraja", color: COLORS.B, dashed: true}
      ],
      describe: point => `${point.n} työviikonloppua: brutto ${euro(point.gross)}`
    });
    document.getElementById("retailForecastGainNote").textContent = forecast.notes?.next || "";
    document.getElementById("retailForecastDiffNote").textContent = forecast.notes?.difference || "";
    document.getElementById("retailForecastSensitivity").textContent = forecast.notes?.sensitivity || "";
  }
  function request() {
    frame.contentWindow?.postMessage({type: "palkka:retail:forecast-request"}, location.origin);
  }
  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === "palkka:retail:forecast") {
      forecast = event.data.forecast ?? null;
      draw();
    } else if (event.data?.type === "palkka:retail:open-forecast") {
      document.querySelector('.tabs [data-view-target="analysis"]')?.click();
      button.click();
    }
  });
  frame.addEventListener("load", request);
  request();
  draw();
}
