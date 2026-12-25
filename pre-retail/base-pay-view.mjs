import { basePayReport } from "../base-pay.js";
import { projectPayroll } from "../model.js";
import { BASE_PREMIUM, ROW_NAMES_KEY } from "../pay-rows.js";
import { getRowNames, setSetting } from "../storage.js";

const MONTHS = ["tammi", "helmi", "maalis", "huhti", "touko", "kesä", "heinä", "elo", "syys", "loka", "marras", "joulu"];
const euros = value => new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" }).format(value);
const whole = value => new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
const decimals = value => new Intl.NumberFormat("fi-FI", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
const day = iso => iso.split("-").map(Number).reverse().join(".");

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
function metric(label, value, note) {
  const box = node("div", "metric");
  box.append(node("span", "", label), node("strong", "", value));
  if (note) box.append(node("small", "", note));
  return box;
}

/** The newest pay level and its change since the first payslip of the year. */
export function payLevel(splits) {
  const counted = splits.filter(split => !split.problem);
  const last = counted.at(-1);
  const key = last?.monthly != null ? "monthly" : "rate";
  const same = counted.filter(split => split[key] != null && (split.monthly != null) === (key === "monthly"));
  if (!last || !same.length) return null;
  const now = same.at(-1), before = same[0];
  return { value: now[key], unit: key === "monthly" ? "€/kk" : "€/h", since: before.record.values.payDate, change: now === before ? null : Math.round((now[key] - before[key]) * 100) / 100 };
}

const WHY = {
  user: "Sinä päätit tämän.",
  hours: "Maksetaan samoilta tunneilta kuin perustyö.",
  steady: "Lähes sama summa lähes joka laskelmalla.",
  rare: "Maksetaan vain harvoin.",
  unclear: "Laskelmat eivät kerro tätä. Valitse, kumpaan se kuuluu."
};
const PROBLEM = {
  rows: "rivit eivät täsmää bruttopalkkaan",
  work: "peruspalkan riviä ei löytynyt",
  hours: "ylityötunteja ei voi erottaa perustunneista"
};

/** Notes about what is missing from the figures, plain text. */
export function gapTexts({ splits, gaps, otherSources }) {
  const texts = [];
  for (const { after, before, amount } of gaps) {
    if (amount < 0) texts.push(`Palkkapäivä ${day(before)}: vuosikertymä on ${euros(-amount)} pienempi kuin tallennetut palkat yhteensä. Tarkista laskelma.`);
    else texts.push(`${after ? `Palkkapäivien ${day(after)} ja ${day(before)} välistä` : `Ennen palkkapäivää ${day(before)}`} puuttuu ${euros(amount)} bruttopalkkaa. Tuo puuttuva laskelma, niin erittely täydentyy.`);
  }
  for (const { record, problem } of splits) if (problem) texts.push(`Palkkapäivä ${day(record.values.payDate)} ei ole mukana: ${PROBLEM[problem]}.`);
  for (const { record, problem, parts } of splits) if (!problem && parts.open) texts.push(`Palkkapäivä ${day(record.values.payDate)}: ${euros(parts.open)} on riveillä, joiden laji on auki. Summa ei ole perusansiossa.`);
  if (otherSources) texts.push("Näytetään vain uusimman laskelman tulolähde. Muiden tulolähteiden palkat eivät ole mukana.");
  return texts;
}

function explain({ record, parts, regular, workHours, overtimeHours, rate }) {
  const body = node("div", "insight-rows");
  const add = (name, value) => { if (value) body.append(line(name, euros(value))); };
  add("Perustyö" + (workHours ? `, ${decimals(workHours)} h` : ""), parts.work);
  add("Peruspalkkaan kuuluvat palkkiot", parts.premium);
  if (parts.overtimeBase) body.append(line(`Ylityötuntien peruspalkka pois, ${decimals(overtimeHours)} h × ${decimals(rate)} €`, euros(-parts.overtimeBase)));
  add("Arkipyhäkorvaus", parts.publicHoliday);
  add("Sairausajan palkka", parts.sickPay);
  add("Työaikapankki ja työajan lyhennys", parts.bank);
  body.append(line("Perusansio", euros(regular)));
  const details = node("details", "month-expand"), summary = node("summary");
  summary.append(node("span", "", "Näin uusin laskelma laskettiin "), node("strong", "", day(record.values.payDate)));
  details.append(summary, body);
  body.append(node("p", "muted", "Eivät kuulu perusansioon:"));
  add("Ylityö" + (parts.overtimeBase ? " peruspalkkoineen" : ""), Math.round((parts.overtime + parts.overtimeBase) * 100) / 100);
  add("Vuoro-, sunnuntai- ja muut lisät", parts.supplements);
  add("Palkkiot ja bonukset", parts.bonus);
  add("Lomapalkka ja lomakorvaus", parts.holidayPay);
  add("Lomaraha", parts.holidayBonus);
  add("Luontoisedut", parts.benefit);
  add("Rivit, joiden laji on auki", parts.open);
  return details;
}

function monthList(months) {
  const list = node("div", "base-months");
  const top = Math.max(...months.map(item => item.regular + item.holidayPay), 1);
  for (const item of months.filter(month => month.days)) {
    const row = node("div", "base-month" + (item.complete ? "" : " partial"));
    const bar = node("span", "base-bar"), fill = node("i"), rest = node("i", "holiday");
    fill.style.width = Math.max(0, item.regular / top * 100) + "%";
    rest.style.width = Math.max(0, item.holidayPay / top * 100) + "%";
    bar.setAttribute("aria-hidden", "true");
    bar.append(fill, rest);
    const value = node("strong", "", whole(item.regular));
    const notes = [item.holidayPay ? `lisäksi lomapalkka ${whole(item.holidayPay)}` : null, item.complete ? null : `vajaa, ${item.days}/${item.workdays} työpäivää`].filter(Boolean);
    row.append(node("span", "", MONTHS[+item.month.slice(5) - 1]), bar, value);
    if (notes.length) row.append(node("small", "", notes.join(", ")));
    list.append(row);
  }
  return list;
}

// The reason stands beside every premium, and the user can always decide otherwise.
function premiumChoices(roles, names) {
  const box = node("div", "base-premiums");
  const shown = roles.filter(role => role.category !== "unknown");
  if (!shown.length) return null;
  box.append(node("h3", "", "Mikä kuuluu peruspalkkaan?"));
  for (const role of shown) {
    const label = node("label", "pay-row-name"), select = node("select");
    const told = [BASE_PREMIUM, "incentive"].includes(names[role.key]) ? names[role.key] : "";
    const guess = role.why === "user" ? "Anna sovelluksen päätellä" : role.role === "ask" ? "Valitse" : `Päätelty: ${role.role === "base" ? "kuuluu peruspalkkaan" : "bonus"}`;
    for (const [value, text] of [["", guess], [BASE_PREMIUM, "Kuuluu peruspalkkaan"], ["incentive", "Bonus, ei peruspalkkaa"]]) {
      const option = node("option", "", text);
      option.value = value;
      select.append(option);
    }
    select.value = told;
    select.addEventListener("change", async () => {
      const saved = await getRowNames();
      if (select.value) saved[role.key] = select.value; else delete saved[role.key];
      await setSetting(ROW_NAMES_KEY, saved);
      document.dispatchEvent(new CustomEvent("pay-row-named"));
    });
    label.append(node("span", "", role.label), select, node("small", role.role === "ask" ? "base-ask" : "", WHY[role.why]));
    box.append(label);
  }
  return box;
}

export function showBasePay(host, records, year, names) {
  const report = basePayReport(projectPayroll(records).active, year, names);
  const counted = report.splits.filter(split => split.regular != null);
  host.replaceChildren();
  if (!report.splits.length) { host.append(node("p", "muted", "Tältä vuodelta ei ole laskelmia.")); return; }

  const complete = report.months.filter(month => month.complete);
  const level = payLevel(report.splits);
  const metrics = node("div", "metrics");
  const change = level?.change == null ? null : level.change === 0 ? `Sama kuin ${day(level.since)}` : `${level.change > 0 ? "+" : "−"}${decimals(Math.abs(level.change))} ${level.unit} alkaen ${day(level.since)}`;
  const average = complete.length ? complete.reduce((total, month) => total + month.regular + month.holidayPay, 0) / complete.length : null;
  metrics.append(
    metric("Palkkataso nyt", level ? `${decimals(level.value)} ${level.unit}` : "Ei tiedossa", change),
    metric("Perusansio kuukaudessa", average == null ? "Ei täyttä kuukautta" : whole(average), average == null ? null : complete.length === 1 ? "Yksi täysi kuukausi, lomapalkka mukana" : `${complete.length} täyden kuukauden keskiarvo, lomapalkka mukana`),
    metric("Laskelmia mukana", `${counted.length} / ${report.splits.length}`)
  );
  host.append(metrics);

  const notes = gapTexts(report);
  if (notes.length === 1) host.append(node("p", "pay-row-notice", notes[0]));
  else if (notes.length) {
    const details = node("details", "pay-row-all"), body = node("div");
    details.append(node("summary", "", `Aukkoja tai tarkistettavaa (${notes.length})`), body);
    for (const text of notes) body.append(node("p", "pay-row-notice", text));
    host.append(details);
  }
  if (counted.length) host.append(monthList(report.months));
  const premiums = premiumChoices(report.roles, names);
  if (premiums) host.append(premiums);
  if (counted.length) host.append(explain(counted.at(-1)));
}

export function installBasePay() {
  let latest = 0;
  document.addEventListener("compact-payments", async ({ detail: { records, year } }) => {
    const turn = ++latest, names = await getRowNames();
    // A newer event may have come while the names were read.
    if (turn === latest) showBasePay(document.getElementById("basePay"), records, year, names);
  });
}
