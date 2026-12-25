import { projectPayroll } from "../model.js";
import { NAMEABLE, ROW_NAMES_KEY, mayMissRows, openRowNames, payRowGroups, rowCheck, rowsExplainPay } from "../pay-rows.js";
import { getRowNames, setSetting } from "../storage.js";

const euros = value => value == null ? "Ei summaa" : new Intl.NumberFormat("fi-FI", {style: "currency", currency: "EUR"}).format(value);
const hours = value => new Intl.NumberFormat("fi-FI", {maximumFractionDigits: 2}).format(value) + " h";
const payslips = count => count === 1 ? "1 laskelma" : count + " laskelmaa";

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text != null) item.textContent = text;
  return item;
}
function line(name, value) {
  const row = node("div", "insight-line");
  row.append(node("span", "", name), node("strong", "", value));
  return row;
}

/** The year's payslips that may be counted, newest rules of the app applied. */
export function yearRecords(records, year) {
  return projectPayroll(records).active.filter(record => record.values.payDate.startsWith(year + "-"));
}

export function showMissingRows(host, records) {
  const count = records.filter(mayMissRows).length;
  host.hidden = !count;
  host.textContent = `${count === 1 ? "Yhdestä laskelmasta" : count + " laskelmasta"} voi puuttua rivejä, koska edellinen versio jätti osan tallentamatta. ` +
    "Valitse samat PDF:t uudelleen Seurannassa. Rivit täydentyvät, eikä palkkoja lasketa kahteen kertaan.";
}

const day = iso => iso.split("-").map(Number).reverse().join(".");
/** Tells of each payslip whether its rows give the gross and the paid amount. */
export function checkTexts(records) {
  const proven = records.filter(rowsExplainPay).length;
  const texts = [];
  for (const record of records.filter(item => !rowsExplainPay(item))) {
    const { gross, net } = rowCheck(record), name = "Palkkapäivä " + day(record.values.payDate) + ": ";
    if (gross) texts.push(name + (gross > 0 ? `riveiltä puuttuu ${euros(gross)} bruttopalkasta.` : `riveillä on ${euros(-gross)} enemmän kuin bruttopalkassa.`));
    else if (net) texts.push(name + `rivien ja maksetun summan ero on ${euros(Math.abs(net))}.`);
    else texts.push(name + "rivejä ei voitu tarkistaa.");
  }
  return { proven, texts };
}

function showCheck(host, records) {
  const { proven, texts } = checkTexts(records);
  host.replaceChildren();
  if (!records.length) return;
  const all = proven === records.length;
  host.append(node("p", all ? "pay-row-proven" : "pay-row-notice", all
    ? `Kaikki rivit löytyivät: ${payslips(proven)}, rivit täsmäävät bruttoon ja maksettuun summaan.`
    : `Rivit täsmäävät bruttoon ja maksettuun summaan ${proven}/${records.length} laskelmassa.`));
  if (all) return;
  const details = node("details", "month-expand"), body = node("div", "insight-rows");
  details.append(node("summary", "", "Näytä laskelmat, joissa on eroa"), body);
  for (const text of texts) body.append(node("p", "", text));
  body.append(node("p", "muted", "Vertaa laskelman rivejä PDF:ään. Vanhan laskelman saat tarkistettua valitsemalla saman PDF:n uudelleen Seurannassa."));
  host.append(details);
}

// The user names a strange row once. The same name is then known on every payslip.
async function showNames(host, records) {
  const names = await getRowNames(), rows = openRowNames(records, names);
  host.hidden = !rows.length;
  host.replaceChildren();
  if (!rows.length) return;
  const open = rows.filter(row => !row.category).length;
  const details = node("details", "pay-row-all"), body = node("div");
  details.append(node("summary", "", open ? `Nimeä tunnistamattomat rivit (${open})` : "Itse nimetyt rivit"), body);
  body.append(node("p", "muted", "Valitse riville laji kerran, niin sovellus tunnistaa sen kaikilla laskelmilla. Summat eivät muutu."));
  for (const row of rows) {
    const label = node("label", "pay-row-name"), select = node("select");
    label.append(node("span", "", `${row.label}, ${euros(row.amount)} (${payslips(row.payslips)})`), select);
    for (const [value, text] of [["", "Ei tietoa"], ...NAMEABLE]) {
      const option = node("option", "", text);
      option.value = value;
      select.append(option);
    }
    select.value = row.category;
    select.addEventListener("change", async () => {
      const saved = await getRowNames();
      if (select.value) saved[row.key] = select.value; else delete saved[row.key];
      await setSetting(ROW_NAMES_KEY, saved);
      document.dispatchEvent(new CustomEvent("pay-row-named"));
    });
    body.append(label);
  }
  const wasOpen = host.dataset.open === "1";
  details.open = wasOpen;
  details.addEventListener("toggle", () => { host.dataset.open = details.open ? "1" : ""; });
  host.append(details);
}

export function installPayRows() {
  const highlights = document.getElementById("payRowHighlights");
  const list = document.getElementById("payRowGroups");
  document.addEventListener("compact-payments", ({detail: {records, year}}) => {
    const chosen = yearRecords(records, year);
    const groups = payRowGroups(chosen);
    const found = id => groups.find(group => group.id === id);
    const metric = (id, label) => {
      const box = node("div", "metric"), group = found(id);
      box.append(node("span", "", label), node("strong", "", group ? euros(group.amount) : "Ei rivejä"));
      return box;
    };
    const always = [["holidayBonus", "Lomaraha"], ["holidayPay", "Lomapalkka"], ["bonus", "Palkkiot ja bonukset"]];
    const whenFound = [["holidayCompensation", "Lomakorvaus"], ["publicHoliday", "Arkipyhäkorvaus"], ["sickPay", "Sairausajan palkka"]];
    highlights.replaceChildren(...[...always, ...whenFound.filter(([id]) => found(id))].map(([id, label]) => metric(id, label)));
    showMissingRows(document.getElementById("payRowMissing"), chosen);
    showCheck(document.getElementById("payRowCheck"), chosen);
    showNames(document.getElementById("payRowNames"), chosen);

    list.replaceChildren(...groups.map(group => {
      const details = node("details", "month-expand");
      const summary = node("summary");
      summary.append(node("span", "", group.label), node("strong", "", euros(group.amount)));
      const body = node("div", "insight-rows");
      for (const row of group.rows) {
        body.append(line(`${row.name} (${payslips(row.payslips)})`, [row.hours == null ? null : hours(row.hours), euros(row.amount)].filter(Boolean).join(" · ")));
      }
      details.append(summary, body);
      return details;
    }));
    if (!groups.length) list.append(node("p", "muted", "Tältä vuodelta ei ole tallennettuja palkkarivejä."));
  });
}
