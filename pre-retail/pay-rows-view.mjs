import { projectPayroll } from "../model.js";
import { mayMissRows, payRowGroups } from "../pay-rows.js";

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
