import { makeLayoutPdf } from "../payslip-layouts/make-pdf.mjs";
// Payslips where a careless reader finds a plausible but wrong or unproven
// answer. `truth` is what a person would answer; null = the paper does not say.
const april = { payDate: "2026-05-15", payPeriodStart: "2026-04-01", payPeriodEnd: "2026-04-30", grossPay: 3000, netPay: 2100, ytdTaxableIncome: 15000 };
const standard = [["Kuukausipalkka", "3 000,00", "15 000,00"], ["Bruttopalkka", "3 000,00", "15 000,00"], ["Ennakonpidätys", "-654,30", "-3 271,50"], ["Työeläkemaksu", "-219,00", "-1 095,00"], ["Työttömyysvakuutusmaksu", "-26,70", "-133,50"], ["Maksetaan", "2 100,00", "10 500,00"]];

function slip(rows, { head = [["Maksupäivä", "15.5.2026"], ["Palkkakausi", "1.4.2026 - 30.4.2026"]], columns = ["", "Kausi", "Vuoden alusta"], title = "Palkkalaskelma", more = "" } = {}) {
  const table = list => `<table>${list.map(row => `<tr>${row.map((cell, i) => `<td class="${i ? "r" : ""}">${cell}</td>`).join("")}</tr>`).join("")}</table>`;
  return `<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:14mm}body{font:9.5pt sans-serif}table{border-collapse:collapse;width:100%}.h{width:55%}td{padding:2px 4px}.r{text-align:right}</style><h1>${title}</h1><div class="h">${table(head)}</div><br>${table([columns, ...rows])}${more}`;
}
const swap = (label, ...cells) => standard.map(row => row[0] === label ? [label, ...cells] : row);
const before = (label, ...rows) => standard.flatMap(row => row[0] === label ? [...rows, row] : [row]);
const hazard = (id, html, truth = april, more = {}) => ({ id: `riski / ${id}`, origin: "oma", group: "riski", truth, html: () => html, mustAsk: true, ...more });

// Text cells at fixed places, for the files that a browser cannot print.
const plainPages = [[[800, [50, "Palkkalaskelma"]], [780, [50, "Maksupäivä"], [150, "15.5.2026"]], [767, [50, "Palkkakausi"], [150, "1.4.2026 - 30.4.2026"]],
  [710, [50, "Selite"], [380, "Kausi"], [480, "Vuoden alusta"]], ...standard.map(([label, now, year], i) => [690 - i * 13, [50, label], [380, now], [480, year]])]];

export const hazards = [
  hazard("vertailu: selvä laskelma", slip(standard), april, { mustAsk: false, group: "vertailu" }),
  hazard("tulostuspäivä ei ole maksupäivä", slip(standard, { head: [["Tulostettu", "3.6.2026"], ["Maksupäivä", "15.5.2026"], ["Palkkakausi", "1.4.2026 - 30.4.2026"], ["Työsuhteen alku", "1.2.2019"]] }), april, { mustAsk: false }),
  hazard("tuntematon luontoisetu puuttuu bruttopalkasta", slip(before("Bruttopalkka", ["Hyvinvointietu", "50,00", "250,00"])), { ...april, grossPay: 3050, ytdTaxableIncome: null }),
  hazard("tuntematon etu bruton jälkeen", slip(before("Ennakonpidätys", ["Henkilöstöetu, verotettava arvo", "75,00", ""])), { ...april, grossPay: null, ytdTaxableIncome: null }),
  hazard("pelkkä kertymä ei kerro alkupäivää", slip(standard, { columns: ["", "Kausi", "Kertymä"] }), { ...april, ytdTaxableIncome: null }),
  hazard("kertymä alkaa verokortin alusta", slip(standard, { columns: ["", "Kausi", "Kertymä 1.3.2026 alkaen"] }), { ...april, ytdTaxableIncome: null }),
  hazard("vuosisarake on edellinen vuosi", slip(standard, { columns: ["", "Kausi", "2025"] }), { ...april, ytdTaxableIncome: null }),
  hazard("lomavuoden kertymä", slip(standard, { columns: ["", "Kausi", "Lomavuoden alusta"] }), { ...april, ytdTaxableIncome: null }),
  hazard("vuoden kertymä on vain rahapalkka", slip([["Rahapalkka", "3 000,00", "15 000,00"], ["Puhelinetu", "20,00", ""], ["Veronalainen palkka", "3 020,00", ""], ["Ennakonpidätys", "-652,52", ""], ["Työeläkemaksu", "-220,46", ""], ["Työttömyysvakuutusmaksu", "-26,88", ""], ["Maksetaan", "2 100,14", ""]]), { ...april, grossPay: 3020, netPay: 2100.14, ytdTaxableIncome: null }),
  hazard("vuoden kertymä on kauden bruttoa pienempi", slip(swap("Bruttopalkka", "3 000,00", "1 500,00")), { ...april, ytdTaxableIncome: null }),
  hazard("tammikuun kertymä on viime vuoden summa", slip(standard.map(row => row[0] === "Bruttopalkka" ? ["Bruttopalkka", "3 000,00", "36 000,00"] : row), { head: [["Maksupäivä", "8.1.2026"], ["Palkkakausi", "1.12.2025 - 31.12.2025"]] }), { ...april, payDate: "2026-01-08", payPeriodStart: "2025-12-01", payPeriodEnd: "2025-12-31", ytdTaxableIncome: null }),
  hazard("kaksi eri bruttoa", slip(before("Ennakonpidätys", ["Bruttopalkka", "3 010,00", ""])), { ...april, grossPay: null }),
  hazard("kaksi eri maksettavaa", slip([...standard, ["Maksetaan tilille", "2 050,00", ""]]), { ...april, netPay: null }),
  hazard("kaksi maksupäivää", slip(standard, { head: [["Maksupäivä", "15.5.2026"], ["Maksupäivä", "29.5.2026"], ["Palkkakausi", "1.4.2026 - 30.4.2026"]] }), { ...april, payDate: null }),
  hazard("kaksi palkkakautta", slip(standard, { head: [["Maksupäivä", "15.5.2026"], ["Palkkakausi", "1.4.2026 - 15.4.2026"], ["Palkkakausi", "16.4.2026 - 30.4.2026"]] }), { ...april, payPeriodStart: null, payPeriodEnd: null }),
  hazard("palkkakausi loppuu ennen alkua", slip(standard, { head: [["Maksupäivä", "15.5.2026"], ["Palkkakausi", "30.4.2026 - 1.4.2026"]] }), { ...april, payPeriodStart: null, payPeriodEnd: null }),
  hazard("maksupäivä vuotta ennen kautta", slip(standard, { head: [["Maksupäivä", "15.5.2025"], ["Palkkakausi", "1.4.2026 - 30.4.2026"]] }), { ...april, payDate: null }),
  hazard("maksupäivä, jota ei ole", slip(standard, { head: [["Maksupäivä", "31.4.2026"], ["Palkkakausi", "1.4.2026 - 30.4.2026"]] }), { ...april, payDate: null }),
  hazard("eri valuutta", slip(standard, { more: "<p>Alla belopp i SEK (kr)</p>" }), { ...april, grossPay: null, netPay: null, ytdTaxableIncome: null }),
  hazard("oikaisulaskelma, kaikki miinuksella", slip([["Kuukausipalkka", "-300,00", "14 700,00"], ["Bruttopalkka", "-300,00", "14 700,00"], ["Ennakonpidätys", "65,43", "-3 206,07"], ["Työeläkemaksu", "21,90", "-1 073,10"], ["Työttömyysvakuutusmaksu", "2,67", "-130,83"], ["Maksetaan", "-210,00", "10 290,00"]]), { ...april, grossPay: -300, netPay: -210, ytdTaxableIncome: 14700 }),
  hazard("erittely ei täsmää bruttoon", slip(swap("Kuukausipalkka", "2 900,00", "15 000,00"))),
  hazard("tuntematon vähennys on eläkemaksun suuruinen", slip(before("Maksetaan", ["Lainalyhennys", "-219,00", ""]))),
  hazard("kaksi eri vähennystä samalla summalla", slip(before("Maksetaan", ["Lounasvähennys", "-50,00", ""], ["Ulosotto", "-50,00", ""]).map(row => row[0] === "Maksetaan" ? ["Maksetaan", "2 050,00", "10 500,00"] : row)), { ...april, netPay: 2050 }),
  hazard("vähennysten yhteissumma ei täsmää erittelyyn", slip(before("Maksetaan", ["Vähennykset yhteensä", "-890,00", ""]))),
  hazard("skannattu laskelma, jossa on piilotettu tekstikerros", null, april, { html: null, pdf: () => makeLayoutPdf(plainPages, { scan: "text" }) }),
  hazard("skannattu laskelma ilman tekstiä", null, null, { html: null, pdf: () => makeLayoutPdf([[]], { scan: "image" }), expect: "rejected" }),
  hazard("sama laskelma ilman skannausta", null, april, { html: null, pdf: () => makeLayoutPdf(plainPages), mustAsk: false, group: "vertailu" }),
  hazard("lasku", slip([["Asennustyö", "3 000,00", ""], ["Alv 25,5 %", "765,00", ""], ["Maksettava yhteensä", "3 765,00", ""]], { title: "LASKU", head: [["Laskun päivä", "15.5.2026"], ["Eräpäivä", "29.5.2026"]] }), null, { expect: "rejected" }),
  hazard("tuntilista", slip([["Tunnit yhteensä", "152,50", ""], ["Ylityöt", "6,25", ""]], { title: "Työaikaraportti", head: [["Jakso", "1.4.2026 - 30.4.2026"]] }), null, { expect: "rejected" }),
  hazard("tulorekisterin yhteenveto", slip([["Rahapalkka yhteensä", "15 000,00", ""], ["Ennakonpidätys yhteensä", "3 271,50", ""]], { title: "Tulorekisteri: tulotiedot 2026", head: [["Tulostettu", "3.6.2026"]] }), null)
];
