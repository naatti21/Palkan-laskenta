import { homeView } from "./home-model.mjs";
import { payrollCsv } from "./csv.mjs";
import { DEMO_SOURCE, demoRecords } from "./demo-data.mjs";
import { clearAllRecords, demoMode, getAllRecords, getIncomeSources, mergeManyRecords } from "../storage.js";

const DEMO_KEY = "palkka-demo";
const NOTICE_KEY = "palkka-retail-notice";
const TAX_CARD_GUIDE = "https://www.vero.fi/henkiloasiakkaat/verokortti-ja-veroilmoitus/verokortti/verokortti-vuodenvaihteessa/";
const formatMoney = new Intl.NumberFormat("fi-FI", {style: "currency", currency: "EUR"});
const formatWhole = new Intl.NumberFormat("fi-FI", {style: "currency", currency: "EUR", maximumFractionDigits: 0});
const formatDate = new Intl.DateTimeFormat("fi-FI", {day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC"});
const formatDay = new Intl.DateTimeFormat("fi-FI", {weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC"});
const formatMonth = new Intl.DateTimeFormat("fi-FI", {month: "long", timeZone: "UTC"});

const money = cents => cents === null ? "–" : formatMoney.format(cents / 100);
const whole = cents => cents === null ? "–" : formatWhole.format(cents / 100);
const signed = cents => (cents > 0 ? "+" : cents < 0 ? "−" : "±") + money(Math.abs(cents));
const percent = share => share === null ? "–" : Math.round(share * 100) + " %";
const day = value => new Date(value + "T00:00:00Z");
const monthName = number => formatMonth.format(new Date(Date.UTC(2026, number - 1, 1)));

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function stat(label, value, note) {
  const box = node("div", "home-stat");
  box.append(node("span", "", label), node("strong", "", value));
  if (note) box.append(node("small", "", note));
  return box;
}

/** Seuranta's opening view: the latest pay, the next payday and the year. */
export function installHome() {
  const tracking = document.querySelector('[data-view="tracking"]');
  const opening = document.getElementById("ledgerOpening");
  // The shared compact view built these blocks; the ones below replace them.
  const [oldLatest, oldYear] = opening.querySelectorAll(":scope > .compact-lead");
  const calendarJump = oldLatest.querySelector("button");
  calendarJump.textContent = "Avaa Historiassa";
  oldLatest.remove();
  oldYear.remove();
  opening.querySelector("h2").textContent = "Verokortti";

  const hero = node("section", "home-hero");
  hero.setAttribute("aria-labelledby", "homeLatestTitle");
  const heroTitle = node("h2", "home-label", "Viimeisin palkka");
  heroTitle.id = "homeLatestTitle";
  const amount = node("strong", "compact-amount");
  const meta = node("p", "home-meta");
  const change = node("p", "home-change");
  const share = node("div", "home-share");
  const shareTrack = node("div", "home-share-track");
  const shareFill = node("div");
  const shareText = node("p");
  shareTrack.setAttribute("aria-hidden", "true");
  shareTrack.append(shareFill);
  share.append(shareTrack, shareText);
  const next = node("p", "home-next");
  hero.append(heroTitle, amount, meta, change, share, next, calendarJump);
  tracking.querySelector(".beta-pdf-slot").before(hero);

  const notice = node("section", "card home-notice");
  notice.hidden = true;
  opening.before(notice);

  const year = node("section", "card home-year");
  const yearHeading = node("div", "section-heading");
  const yearTitle = node("h2");
  yearHeading.append(yearTitle, document.getElementById("dashboardYear"));
  const yearAmount = node("strong", "home-year-amount");
  const yearMeta = node("p", "home-meta");
  const chart = node("div", "home-chart");
  chart.setAttribute("role", "group");
  const legend = node("p", "home-legend");
  legend.append(node("span", "is-net", "Netto"), node("span", "is-gross", "Bruton ja neton erotus"));
  const reading = node("p", "home-reading");
  reading.setAttribute("role", "status");
  const stats = node("div", "home-stats");
  const caution = node("p", "home-caution");
  year.append(yearHeading, yearAmount, yearMeta, chart, legend, reading, stats, caution);
  const more = tracking.querySelector(".beta-compact-dashboard");
  year.append(document.getElementById("dashboardMore"));
  more.replaceWith(year);

  let selectedMonth = null, shownYear = null;

  function drawLatest(view, sourceName) {
    const {latest} = view;
    hero.hidden = !latest;
    if (!latest) return;
    amount.textContent = money(latest.net);
    const source = latest.payments > 1 ? latest.payments + " maksua" : sourceName(latest.incomeSourceId);
    meta.textContent = formatDate.format(day(latest.date)) + " · " + source;
    change.hidden = latest.change === null;
    change.textContent = latest.change === null ? "" : signed(latest.change) + " edelliseen palkkaan";
    change.classList.toggle("is-up", latest.change > 0);
    share.hidden = latest.kept === null;
    if (latest.kept !== null) {
      shareFill.style.width = Math.max(0, Math.min(100, latest.kept * 100)) + "%";
      shareText.textContent = "Bruttosta " + money(latest.gross) + " jäi käteen " + percent(latest.kept);
    }
    next.hidden = !view.next;
    if (view.next) {
      const left = view.next.daysLeft;
      next.replaceChildren(node("span", "", "Seuraava palkkapäivä, arvio"), node("strong", "",
        formatDay.format(day(view.next.date)) + " · " +
        (left === 0 ? "tänään" : left === 1 ? "huomenna" : left + " päivän päästä")));
    }
  }

  function drawReading(view) {
    const month = view.months[selectedMonth - 1];
    if (!month) { reading.textContent = ""; return; }
    const name = monthName(month.month);
    const title = name[0].toUpperCase() + name.slice(1);
    reading.textContent = !month.payments ? title + ": ei tallennettuja maksuja"
      : `${title}: netto ${money(month.net)} · brutto ${money(month.gross)}`;
    for (const bar of chart.children)
      bar.setAttribute("aria-pressed", String(Number(bar.dataset.month) === selectedMonth));
  }

  function drawYear(view) {
    yearTitle.textContent = "Vuosi " + view.year;
    yearAmount.textContent = money(view.net);
    yearMeta.textContent = view.payments
      ? "nettona tilille · " + view.payments + (view.payments === 1 ? " maksu" : " maksua")
      : "Ei toteutuneita maksuja tältä vuodelta";
    if (shownYear !== view.year || selectedMonth === null) {
      shownYear = view.year;
      selectedMonth = view.months.findLast(month => month.payments)?.month ?? null;
    }
    const top = Math.max(1, ...view.months.map(month => Math.max(month.gross ?? 0, month.net ?? 0)));
    chart.setAttribute("aria-label", "Maksetut palkat kuukausittain " + view.year);
    chart.replaceChildren(...view.months.map(month => {
      const bar = node("button", "home-bar");
      bar.type = "button";
      bar.dataset.month = month.month;
      const name = monthName(month.month);
      bar.setAttribute("aria-label", name + ": " + (month.payments ? "netto " + money(month.net) : "ei maksuja"));
      const column = node("span", "home-bar-column");
      if (month.net !== null && month.net > 0) {
        const gross = node("span", "home-bar-gross"), net = node("span", "home-bar-net");
        gross.style.height = Math.max(0, (month.gross ?? 0) - month.net) / top * 100 + "%";
        net.style.height = month.net / top * 100 + "%";
        column.append(gross, net);
      } else if (month.payments) column.append(node("span", "home-bar-unknown", "?"));
      bar.append(column, node("small", "", String(month.month)));
      bar.addEventListener("click", () => { selectedMonth = month.month; drawReading(view); });
      return bar;
    }));
    chart.hidden = legend.hidden = stats.hidden = !view.payments;
    drawReading(view);

    stats.replaceChildren(
      stat("Netto kuukaudessa", whole(view.monthlyAverage), "keskimäärin"),
      stat("Käteen bruttosta", percent(view.kept), "koko vuosi"),
      stat("Paras kuukausi", view.best ? whole(view.best.net) : "–", view.best ? monthName(view.best.month) : ""));
    if (view.versusLastYear) stats.append(stat("Vuoteen " + (view.year - 1),
      (view.versusLastYear.difference >= 0 ? "+" : "−") + whole(Math.abs(view.versusLastYear.difference)),
      view.versusLastYear.partial ? "nettona, sama jakso" : "nettona"));
    caution.hidden = !view.unresolved;
    caution.textContent = view.unresolved
      ? `${view.unresolved} ratkaisematonta palkkaa ei ole mukana summissa. Tarkista ne Historiasta.` : "";
  }

  // The calculator starts from next year, which is 2028 in January 2027.
  function setPlanYear(year) {
    const frame = document.getElementById("plannerFrame");
    const apply = () => {
      const doc = frame?.contentDocument;
      const input = doc?.getElementById("planYear");
      if (!input || doc.readyState !== "complete") return false;
      if (input.value !== String(year)) {
        input.value = String(year);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return true;
    };
    if (!apply()) frame?.addEventListener("load", apply, { once: true });
  }

  // Tax cards for 2027 apply from 1 January 2027 (vero.fi). Other years are
  // not announced here before their date has been checked from the source.
  function drawNotice(view) {
    let dismissed = false;
    try { dismissed = localStorage.getItem(NOTICE_KEY) === "taxcard-2027"; } catch { /* optional preference */ }
    notice.hidden = dismissed || !view.latest || view.today < "2026-12-01" || view.today > "2027-01-31";
    if (notice.hidden || notice.childElementCount) return;
    const plan = node("button", "", "Suunnittele vuosi 2027");
    plan.type = "button";
    plan.addEventListener("click", () => {
      setPlanYear(2027);
      document.querySelector('.tabs [data-view-target="planning"]').click();
    });
    const link = node("a", "", "Lue lisää vero.fi:stä");
    link.href = TAX_CARD_GUIDE;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const close = node("button", "home-notice-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Piilota verokorttimuistutus");
    close.addEventListener("click", () => {
      try { localStorage.setItem(NOTICE_KEY, "taxcard-2027"); } catch { /* optional preference */ }
      notice.hidden = true;
    });
    const actions = node("div", "home-notice-actions");
    actions.append(plan, link);
    notice.append(node("h2", "", "Vuoden 2027 verokortti"), close,
      node("p", "", "Uusi verokortti on voimassa 1.1.2027 alkaen. Tarkista OmaVerosta, riittääkö tuloraja koko vuoden palkoille."),
      actions);
  }

  document.addEventListener("compact-payments", ({detail}) => {
    const view = homeView(detail.records, Number(detail.year));
    drawLatest(view, detail.sourceName);
    drawYear(view);
    drawNotice(view);
  });
}

/** Example mode and the spreadsheet export. Run after the shared app has started. */
export function installProductTools() {
  const demoButton = document.getElementById("retailDemoStart");
  demoButton.disabled = false;
  demoButton.addEventListener("click", () => {
    try { sessionStorage.setItem(DEMO_KEY, "1"); } catch {
      demoButton.textContent = "Esimerkkitila ei toimi tässä selaimessa";
      return;
    }
    location.reload();
  });

  document.getElementById("csvButton").addEventListener("click", async () => {
    const [records, sources] = await Promise.all([getAllRecords(), getIncomeSources()]);
    const status = document.getElementById("csvStatus");
    if (!records.length) { status.textContent = "Ei vielä palkkoja vietäväksi."; return; }
    const names = new Map(sources.map(source => [source.id, source.name]));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([payrollCsv(records, id => names.get(id) || "")], {type: "text/csv;charset=utf-8"}));
    link.download = (demoMode ? "palkka-esimerkki-" : "palkat-") + homeView([], 2026).today + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 0);
    status.textContent = "Taulukko luotu. Se avautuu Excelissä ja muissa taulukko-ohjelmissa.";
  });
}

/** In example mode, fill the separate example database before the app reads it. */
export async function prepareDemo() {
  if (!demoMode) return;
  document.documentElement.classList.add("retail-demo");
  await clearAllRecords();
  await mergeManyRecords(demoRecords(), [DEMO_SOURCE]);
  const banner = document.getElementById("retailDemoBanner");
  banner.hidden = false;
  document.getElementById("retailDemoEnd").addEventListener("click", () => {
    sessionStorage.removeItem(DEMO_KEY);
    location.reload();
  });
}
