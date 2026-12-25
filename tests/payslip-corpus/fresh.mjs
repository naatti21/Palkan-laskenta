// Payslips in structures and words that the reader was not written for. The other
// templates were used while the reader was made, so they tell too good a story.
import { calculate, rowsOf, scenarios, truthOf } from "./ledger.mjs";
import { printer } from "./templates.mjs";

const NAMES = [
  { month: "Kk-palkka", hours: "Perustuntipalkka", ot50: "Ylityökorvaus 50%", ot100: "Ylityökorvaus 100%", evening: "Iltatyölisä", sunday: "Sunnuntaikorotus 100%", holidayPay: "Vuosilomapalkka", holidayBonus: "Lomaltapaluuraha",
    bonus: "Tulospalkka", correction: "Takautuva palkantarkistus", odd: "Olosuhdelisä", phone: "Matkapuhelinetu", car: "Vapaa autoetu", daily: "Päivärahat kotimaa", km: "Km-korvaukset", union: "Ammattiyhdistysmaksu", distraint: "Ulosmittaus", parking: "Henkilökuntaruokailu",
    tax: "Vero", taxRefund: "Vero, oikaisu", taxExtra: "Lisävero", pension: "TyEL-maksu, työntekijä", unemployment: "TVR-maksu, työntekijä" },
  { month: "Kiinteä kuukausipalkka", hours: "Työaika, tuntipalkka", ot50: "Vrk-ylityö 50 %", ot100: "Vrk-ylityö 100 %", evening: "Iltavuorolisä", sunday: "Sunnuntailisä", holidayPay: "Loma-ajan palkka", holidayBonus: "Lomaraha 50 %",
    bonus: "Bonuspalkkio", correction: "Palkkaoikaisu", odd: "Kielilisä", phone: "Puhelinetu", car: "Autoetu, vapaa", daily: "Kokopäiväraha", km: "Kilometrikorvaus", union: "AY-maksu", distraint: "Ulosottopidätys", parking: "Autopaikka",
    tax: "Ennakonpidätys", taxRefund: "Ennakonpidätyksen oikaisu", taxExtra: "Lisäpidätys", pension: "Työntekijän eläkevakuutusmaksu", unemployment: "Työntekijän työttömyysvak.maksu" }
];
const date = (iso, pad) => iso.split("-").reverse().map(part => pad ? part : Number(part)).join(".");
const esc = text => String(text ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const page = (body, css = "") => `<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:12mm}body{font:9pt sans-serif}table{border-collapse:collapse}td{padding:2px 5px;vertical-align:top}.r{text-align:right;white-space:nowrap}.w{width:100%}${css}</style>${body}`;
const row = cells => `<tr>${cells.map((cell, i) => `<td class="${i ? "r" : ""}">${esc(cell)}</td>`).join("")}</tr>`;
const qty = (item, m) => item.qty == null ? ["", ""] : [m(item.qty), m(item.price)];
const deductions = (slip, w) => [...slip.taxes, { key: "pension", amount: slip.pension }, { key: "unemployment", amount: slip.unemployment }, ...slip.after].map(item => [w[item.key], item.amount]);

export const freshTemplates = {
  // Earnings on the left, deductions on the right, each with its own sum.
  vierekkain(slip, w, m) {
    const left = [...slip.pay, ...slip.benefits], right = deductions(slip, w);
    const total = right.reduce((sum, [, amount]) => sum + amount, 0);
    return page(`<h2>Palkkaerittely</h2><p>Maksupäivä: ${date(slip.payDate)} &nbsp; Palkkakausi: ${date(slip.start)} - ${date(slip.end)}</p>
      <table class="w"><tr><td style="width:55%"><table class="w">${row(["Ansiot", "Määrä", "á", "Summa"])}${left.map(item => row([w[item.key], ...qty(item, m), m(item.amount)])).join("")}${row(["Bruttopalkka", "", "", m(slip.taxable)])}</table></td>
      <td><table class="w">${row(["Vähennykset", "Summa"])}${right.map(([name, amount]) => row([name, m(amount)])).join("")}${row(["Vähennykset yhteensä", m(total)])}</table></td></tr></table>
      <table class="w">${slip.extra.map(item => row([w[item.key], m(item.amount)])).join("")}${row(["Nettopalkka tilille", m(slip.paid)])}</table>
      <p>Vuoden alusta: Veronalainen tulo ${m(slip.year.taxable)} &nbsp; Ennakonpidätys ${m(slip.year.tax)}</p>`);
  },
  // Sections with headings, amount first in some columns, a plus or minus sum.
  osiot(slip, w, m) {
    const block = (title, rows) => rows.length ? `<h4>${title}</h4><table class="w">${rows.map(row).join("")}</table>` : "";
    return page(`<h2>PALKKALASKELMA</h2><table>${row(["Palkanmaksupäivä", date(slip.payDate, true)])}${row(["Ansaintajakso", `${date(slip.start, true)} – ${date(slip.end, true)}`])}</table>
      ${block("RAHAPALKAT", slip.pay.map(item => [w[item.key], ...(item.qty == null ? [""] : [`${m(item.qty)} h x ${m(item.price)} €/h`]), m(item.amount) + " €"]))}
      ${block("LUONTOISEDUT", slip.benefits.map(item => [w[item.key], "", m(item.amount) + " €"]))}
      ${block("BRUTTO", [["Bruttopalkka yhteensä", "", m(slip.taxable) + " €"]])}
      ${block("VÄHENNYKSET", deductions(slip, w).map(([name, amount]) => [name, "", m(-amount) + " €"]))}
      ${block("VEROTTOMAT KORVAUKSET", slip.extra.map(item => [w[item.key], "", m(item.amount) + " €"]))}
      ${block("MAKSETAAN", [["Maksetaan tilille", "", m(slip.paid) + " €"]])}
      ${block("KERTYMÄT VUODEN ALUSTA", [["Veronalainen palkka", "", m(slip.year.taxable) + " €"], ["Pidätetty vero", "", m(-slip.year.tax) + " €"]])}`);
  },
  // Printed by an old line printer: dots lead to the amount.
  rivikirjoitin(slip, w, m) {
    const line = (name, amount, middle = "") => esc((name + " ").padEnd(34, ".") + middle.padStart(20) + amount.padStart(14));
    const lines = [`PALKKAKUITTI        MAKSUPÄIVÄ ${date(slip.payDate, true)}`, `PALKKAKAUSI ${date(slip.start, true)}-${date(slip.end, true)}`, "",
      ...slip.pay.map(item => line(w[item.key], m(item.amount), item.qty == null ? "" : `${m(item.qty)} * ${m(item.price)}`)), ...slip.benefits.map(item => line(w[item.key], m(item.amount))),
      line("BRUTTO", m(slip.taxable)), "", ...deductions(slip, w).map(([name, amount]) => line(name, amount < 0 ? m(-amount) : m(amount) + "-")), ...slip.extra.map(item => line(w[item.key], m(item.amount))), "",
      line("NETTO", m(slip.paid)), "", line("KERTYMÄ 1.1. ALKAEN, BRUTTO", m(slip.year.taxable)), line("KERTYMÄ 1.1. ALKAEN, VERO", m(slip.year.tax))];
    return page(`<pre style="font:9pt monospace">${lines.join("\n")}</pre>`);
  },
  // One table: what is paid in one column, what is taken in the next.
  sarakkeet(slip, w, m) {
    const line = (code, name, item, paid, taken) => row([code + " " + name, ...qty(item, m), paid, taken]);
    const taken = slip.pension + slip.unemployment + slip.tax + slip.after.reduce((sum, item) => sum + item.amount, 0);
    return page(`<h3>Palkkaerittely</h3><table>${row(["Maksupvm", date(slip.payDate)])}${row(["Palkkajakso", `${date(slip.start)}-${date(slip.end)}`])}</table><table class="w">
      ${row(["Palkkalaji", "Yksiköt", "Yksikköhinta", "Ansiot", "Vähennykset"])}
      ${[...slip.pay, ...slip.benefits].map((item, i) => line(1010 + i * 10, w[item.key], item, m(item.amount), "")).join("")}
      ${deductions(slip, w).map(([name, amount], i) => line(9010 + i * 10, name, {}, "", m(amount))).join("")}
      ${slip.extra.map((item, i) => line(7010 + i * 10, w[item.key], item, m(item.amount), "")).join("")}
      ${row(["Yhteensä", "", "", m(slip.taxable + slip.extra.reduce((sum, item) => sum + item.amount, 0)), m(taken)])}</table>
      <table>${row(["Veronalainen palkka", m(slip.taxable)])}${row(["Maksetaan", m(slip.paid)])}</table>
      <table>${row(["Vuoden alusta", ""])}${row(["Veronalainen palkka", m(slip.year.taxable)])}${row(["Ennakonpidätys", m(slip.year.tax)])}</table>`);
  },
  // The answer first, then the rows of this period and of the year side by side.
  kausijavuosi(slip, w, m) {
    const y = slip.year;
    return page(`<table class="w"><tr><td><b>Maksetaan tilille</b><br>${m(slip.paid)} €</td><td><b>Palkanmaksupäivä</b><br>${date(slip.payDate)}</td><td><b>Palkkakausi</b><br>${date(slip.start)} – ${date(slip.end)}</td></tr></table>
      <table class="w" style="margin-top:8mm">${row(["Erittely", "Kausi", "Vuosi"])}
      ${[...slip.pay, ...slip.benefits].map(item => row([w[item.key] + (item.qty == null ? "" : `, ${m(item.qty)} h`), m(item.amount), m(item.amount * 3)])).join("")}
      ${row(["Bruttoansiot", m(slip.taxable), m(y.taxable)])}
      ${deductions(slip, w).map(([name, amount]) => row([name, m(-amount), m(-amount * 3)])).join("")}
      ${slip.extra.map(item => row([w[item.key], m(item.amount), m(item.amount * 3)])).join("")}</table>`);
  }
};

export const freshCases = Object.entries(freshTemplates).flatMap(([name, template], t) => Object.entries(scenarios).map(([id, scenario], i) => {
  const slip = calculate(scenario);
  return { id: `${name} / ${id}`, group: "uusi pohja", origin: "oma", truth: { ...truthOf(slip), previousYearTaxableIncome: null, ...(name === "kausijavuosi" ? { withholdingYtd: slip.taxes.length > 1 ? null : -3 * slip.tax / 100 || 0 } : {}) }, rows: rowsOf(slip),
    html: () => template(slip, NAMES[(t + i) % 2], printer(name === "osiot" && i % 3 === 0 ? "nbsp" : "plain")) };
}));
