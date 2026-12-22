// Prints a calculated payslip as HTML in the structures of public payslip
// models (docs/pdf-tuonti.md tells which picture each one follows). A browser
// turns the HTML into a PDF, so fonts, kerning and tables are real.
const WORDS = {
  fi: { title: "Palkkalaskelma", payDate: "Maksupäivä", period: "Palkkakausi", month: "Kuukausipalkka", hours: "Tuntipalkka", ot50: "Ylityö 50 %", ot100: "Ylityö 100 %",
    evening: "Iltalisä", sunday: "Sunnuntaityö", holidayPay: "Lomapalkka", holidayBonus: "Lomaraha", bonus: "Tulospalkkio", correction: "Palkan oikaisu 03/2026", odd: "Olosuhdekorvaus X",
    phone: "Puhelinetu", car: "Autoetu", daily: "Kokopäiväraha", km: "Kilometrikorvaus", union: "Ay-jäsenmaksu", distraint: "Ulosotto", parking: "Pysäköintipaikka",
    tax: "Ennakonpidätys", taxRefund: "Ennakonpidätys oikaisu", taxExtra: "Ennakonpidätys lisäpidätys", pension: "Työeläkemaksu", unemployment: "Työttömyysvakuutusmaksu",
    cash: "Rahapalkka", gross: "Bruttopalkka", taxable: "Ennakonpidätyksen alainen palkka", net: "Nettopalkka", paid: "Maksetaan", deductions: "Vähennykset yhteensä",
    qty: "Määrä", price: "á-hinta", now: "Palkkakausi", year: "Vuoden alusta", previous: "Edellinen vuosi", kind: "Palkkalaji" },
  sv: { title: "Lönespecifikation", payDate: "Betalningsdag", period: "Löneperiod", month: "Månadslön", hours: "Timlön", ot50: "Övertid 50 %", ot100: "Övertid 100 %",
    evening: "Kvällstillägg", sunday: "Söndagsarbete", holidayPay: "Semesterlön", holidayBonus: "Semesterpremie", bonus: "Resultatpremie", correction: "Lönekorrigering", odd: "Särskild ersättning X",
    phone: "Telefonförmån", car: "Bilförmån", daily: "Dagtraktamente", km: "Kilometerersättning", union: "Medlemsavgift", distraint: "Utmätning", parking: "Bilplats",
    tax: "Förskottsinnehållning", taxRefund: "Förskottsinnehållning korrigering", taxExtra: "Förskottsinnehållning tillägg", pension: "Arbetspensionsavgift", unemployment: "Arbetslöshetsförsäkringspremie",
    cash: "Penninglön", gross: "Bruttolön", taxable: "Skattepliktig lön", net: "Nettolön", paid: "Utbetalas", deductions: "Avdrag totalt",
    qty: "Antal", price: "à-pris", now: "Löneperiod", year: "Från årets början", previous: "Föregående år", kind: "Löneart" },
  en: { title: "Payslip", payDate: "Payment date", period: "Pay period", month: "Monthly salary", hours: "Hourly pay", ot50: "Overtime 50%", ot100: "Overtime 100%",
    evening: "Evening supplement", sunday: "Sunday work", holidayPay: "Holiday pay", holidayBonus: "Holiday bonus", bonus: "Performance bonus", correction: "Salary correction", odd: "Special compensation X",
    phone: "Phone benefit", car: "Car benefit", daily: "Daily allowance", km: "Mileage allowance", union: "Union fee", distraint: "Distraint", parking: "Parking space",
    tax: "Withholding tax", taxRefund: "Withholding tax correction", taxExtra: "Withholding tax extra", pension: "Pension contribution", unemployment: "Unemployment insurance contribution",
    cash: "Salary in money", gross: "Gross pay", taxable: "Taxable income", net: "Net pay", paid: "To be paid", deductions: "Total deductions",
    qty: "Quantity", price: "Unit price", now: "Pay period", year: "Year to date", previous: "Previous year", kind: "Item" }
};

const group = (digits, separator) => digits.replace(/\B(?=(\d{3})+$)/g, separator);
const STYLES = {
  plain: { separator: " ", decimal: "," }, tight: { separator: "", decimal: "," }, dotted: { separator: ".", decimal: "," },
  nbsp: { separator: "\u00A0", decimal: "," }, thin: { separator: "\u202F", decimal: "," }, euro: { separator: " ", decimal: ",", suffix: " €" },
  trailing: { separator: " ", decimal: ",", trailingMinus: true }, english: { separator: ",", decimal: "." }, unicodeMinus: { separator: " ", decimal: ",", minus: "−" }
};

export function printer(name = "plain") {
  const style = STYLES[name];
  return cents => {
    if (cents == null) return "";
    const digits = String(Math.abs(cents)).padStart(3, "0");
    const text = group(digits.slice(0, -2), style.separator) + style.decimal + digits.slice(-2);
    const sign = cents < 0 ? style.minus ?? "-" : "";
    return (style.trailingMinus && sign ? `${text}-` : sign + text) + (style.suffix ?? "");
  };
}

const fiDate = iso => iso.split("-").reverse().map(Number).join(".");
const esc = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const tr = (cells, cls = "") => `<tr class="${cls}">${cells.map((cell, i) => `<td class="${i ? "r" : ""}">${esc(cell ?? "")}</td>`).join("")}</tr>`;
const page = (body, css = "") => `<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:14mm}body{font:9pt sans-serif}table{border-collapse:collapse;width:100%}td{padding:2px 4px;vertical-align:top}.r{text-align:right;white-space:nowrap}.b{font-weight:bold}h1{font-size:14pt}.break{break-before:page}${css}</style>${body}`;

// The rows between the first pay row and the paid amount, in printing order.
function ledgerRows(slip, w, { sign = -1, showTaxable = false, deductionTotal = false } = {}) {
  const row = (key, amount, year = null, more = {}) => ({ key, label: w[key], amount, year, ...more });
  const y = slip.year;
  const withheld = slip.tax + slip.pension + slip.unemployment;
  return [
    ...slip.pay.map(item => row(item.key, item.amount, null, item)),
    row("cash", slip.cash, y.cash, { bold: true }),
    ...slip.benefits.map(item => row(item.key, item.amount)),
    row(showTaxable ? "taxable" : "gross", slip.taxable, y.taxable, { bold: true }),
    ...slip.taxes.map((item, i) => row(item.key, sign * item.amount, i ? null : y.tax * sign)),
    row("pension", sign * slip.pension, sign * y.pension), row("unemployment", sign * slip.unemployment, sign * y.unemployment),
    ...(deductionTotal ? [row("deductions", sign * withheld)] : []),
    row("net", slip.net, null, { bold: true }),
    ...slip.after.map(item => row(item.key, sign * item.amount)),
    ...slip.extra.map(item => row(item.key, item.amount)),
    row("paid", slip.paid, y.paid, { bold: true })
  ];
}

const shown = (hide, key, value) => hide.includes(key) ? "" : value;

export const templates = {
  // Header box, period and year columns (Netvisor help page, picture 2023).
  netvisor(slip, { w, money, hide, change }) {
    const rows = change(ledgerRows(slip, w, { sign: 1 }));
    const noYear = hide.includes("year");
    return page(`<div style="margin-left:55%"><b>${w.title}</b> 1 (2)<table border="1"><tr><td>${shown(hide, "payDate", `${w.payDate}<br><b>${fiDate(slip.payDate)}</b>`)}</td><td>${shown(hide, "period", `${w.period}<br><b>${fiDate(slip.start)} - ${fiDate(slip.end)}</b>`)}</td></tr>
      <tr><td>Ammattinimike<br><b>Testaaja</b></td><td>Työsuhteen aloituspäivä<br><b>1.4.2021</b></td></tr></table></div><p>Testikatu 1<br>00000 Testilä</p>
      <table>${tr(["", w.qty, w.price, w.now, noYear ? "" : w.year], "b")}${rows.map(r => tr([r.bold ? r.label.toUpperCase() : r.label, r.qty == null ? "" : money(r.qty).replace(" €", ""), r.price == null ? "" : money(r.price), money(r.amount), noYear ? "" : money(r.year)], r.bold ? "b" : "")).join("")}</table>`);
  },
  // Paid amount at the top, thin grey table (Netvisor, picture 2019).
  netvisorOld(slip, { w, money, hide, change }) {
    const rows = change(ledgerRows(slip, w, { sign: 1 }));
    const paid = rows.at(-1).amount;
    return page(`<table><tr><td><h1>${w.title.toUpperCase()}</h1></td><td>${shown(hide, "payDate", `<small>${w.payDate.toUpperCase()}</small><br><big>${fiDate(slip.payDate)}</big>`)}</td><td>${shown(hide, "period", `<small>${w.period.toUpperCase()}</small><br><big>${fiDate(slip.start)} - ${fiDate(slip.end)}</big>`)}</td></tr>
      <tr><td>Palkansaaja Testi Henkilö</td><td>${w.paid}</td><td><big>${money(paid)}</big></td></tr></table><br>
      <table style="font-size:7.5pt">${tr(["SELITE", w.qty.toUpperCase(), "A-HINTA", "SUMMA (EUR)", hide.includes("year") ? "" : w.year.toUpperCase()])}${rows.map(r => tr([r.label, r.qty == null ? "" : money(r.qty).replace(" €", ""), r.price == null ? "" : money(r.price), money(r.amount), hide.includes("year") ? "" : money(r.year)])).join("")}</table>`);
  },
  // Serif form with "quantity * price =" and a result column (Asteri demo).
  asteri(slip, { w, money, hide, change }) {
    const rows = change(ledgerRows(slip, w, { showTaxable: true }));
    const y = slip.year;
    const amount = key => rows.find(r => r.key === key).amount;
    const pay = rows.slice(0, rows.findIndex(r => r.key === "cash"));
    const list = rows.filter(r => ["pension", "unemployment"].includes(r.key) || slip.after.some(a => a.key === r.key));
    const line = (label, a, b, c, d, cls = "") => `<tr class="${cls}"><td>${esc(label)}</td><td class="r">${a}</td><td class="r">${b}</td><td class="r">${c}</td><td class="r">${d}</td></tr>`;
    return page(`<table><tr><td>Asteri-mallin mukainen Oy</td><td class="r"><h1>PALKKALASKELMA</h1></td></tr></table>
      <table style="border:1px solid"><tr><td>Tehtävänimike</td><td>Testaaja</td><td>Pankki</td><td>Testipankki</td><td>${shown(hide, "period", "Palkkajakso")}</td><td>${shown(hide, "period", `<b>${fiDate(slip.start)} - ${fiDate(slip.end)}</b>`)}</td></tr>
      <tr><td>Työsuhde alkoi</td><td>1.8.1990</td><td></td><td></td><td>${shown(hide, "payDate", "Maksupäivä")}</td><td>${shown(hide, "payDate", fiDate(slip.payDate))}</td></tr></table>
      <table>${line("Rahapalkka:", "", "", "", "", "b")}${pay.map(r => line(`   ${r.label.toLowerCase()}`, r.qty == null ? "1 *" : `${money(r.qty)} *`, `${money(r.price ?? r.amount)} =`, money(r.amount), "")).join("")}
      ${line("Rahapalkka", "", "", money(amount("cash")), money(amount("cash")))}${rows.filter(r => slip.benefits.some(b => b.key === r.key)).map(r => line(r.label, "", "", money(r.amount), "")).join("")}
      ${line("Ennakonpidätyksen alainen tulo", "", "", money(amount("taxable")), "", "b")}${rows.filter(r => slip.taxes.some(t => t.key === r.key)).map(r => line(r.label, "", "", "", money(r.amount), "b")).join("")}
      ${line("Vähennykset:", "", "", "", "", "b")}${list.map(r => line(`   ${r.label.toLowerCase()}`, "", "", money(-r.amount), "")).join("")}${line("", "", "", "", money(list.reduce((t, r) => t + r.amount, 0)))}
      ${rows.filter(r => slip.extra.some(e => e.key === r.key)).map(r => line(r.label, "", "", "", money(r.amount))).join("")}${line("MAKSETAAN EURO", "", "", "", money(amount("paid")), "b")}</table>
      ${hide.includes("year") ? "" : `<b>Kertymätiedot vuoden alusta:</b><table style="border:1px solid"><tr><td>Rahapalkka</td><td class="r">${money(y.cash)}</td><td>Ennakonpidätys</td><td class="r">${money(y.tax)}</td></tr><tr><td>Ep:n alainen palkka</td><td class="r">${money(y.taxable)}</td><td>Palkansaajalle maksettu</td><td class="r">${money(y.paid)}</td></tr></table>`}`, "body{font-family:serif}");
  },
  // Pay rows and three summary tables, two of them side by side (Palkka.fi).
  palkkafi(slip, { w, money, hide, change }) {
    const all = change(ledgerRows(slip, w));
    const rows = all.filter(r => !["cash", "gross", "paid"].includes(r.key) && !slip.benefits.some(b => b.key === r.key));
    const y = slip.year;
    const list = (title, items) => `<table><tr><td colspan="2" style="background:#eee">${title}</td></tr>${tr(["Palkkalaji", "Yhteensä"], "b")}${items.map(([label, value]) => tr([label, money(value)])).join("")}</table>`;
    const net = rows.find(r => r.key === "net");
    const rest = rows.filter(r => r !== net);
    return page(`<h1>Palkkalaskelma</h1><table><tr><td>Tilinumero</td><td></td><td>${shown(hide, "period", "Palkkakausi")}</td><td>${shown(hide, "period", `${fiDate(slip.start)} - ${fiDate(slip.end)}`)}</td></tr><tr><td></td><td></td><td>${shown(hide, "payDate", "Palkanmaksupäivä")}</td><td>${shown(hide, "payDate", fiDate(slip.payDate))}</td></tr></table>
      <table>${tr(["Palkkalaji", "Määrä (kpl / tunti / km)", "Yksikköhinta (0,00€)", "Yhteensä (0,00€)"], "b")}${rest.map(r => tr([r.label, r.qty == null ? "" : money(r.qty), r.price == null ? "" : money(r.price), money(r.amount)])).join("")}${tr(["Nettopalkka", "", "", money(all.at(-1).amount)])}</table><br>
      <div style="display:flex;gap:30px"><div style="flex:1">${list("Lisätiedot palkkakaudesta", [["Rahapalkka", slip.cash], ...slip.benefits.map(b => [w[b.key], b.amount]), ["Ennakonpid. alainen ansio", slip.taxable]])}</div>
      <div style="flex:1">${hide.includes("year") ? "" : list(`Kaikki vuoden ${slip.payDate.slice(0, 4)} maksupäivien palkat`, [["Rahapalkka", y.cash], ["Ennakonpid. alainen ansio", y.taxable], ["Työeläkemaksu", -y.pension], ["Työttömyysvakuutusmaksu", -y.unemployment]])}</div></div>
      <div style="width:48%">${list("Edellinen vuosi", [["Ennakonpid. alainen ansio", slip.previous]])}</div>`);
  },
  // Typewriter print with decimal points and a certificate table (Monetra).
  julkinen(slip, { w, hide, change }) {
    const money = cents => (cents < 0 ? "-" : "") + `${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, "0")}`;
    const rows = change(ledgerRows(slip, w, { sign: 1, showTaxable: true })).filter(r => !["cash", "net"].includes(r.key));
    const names = { taxable: "Veronal ans yht", tax: "Vero yhteensä", pension: "Eläkevak.maksu", unemployment: "Tyött vak maksu", paid: "Maksettava yht" };
    const days = slip.start.slice(8) + slip.start.slice(5, 7) + "-" + slip.end.slice(8) + slip.end.slice(5, 7);
    const line = r => `${days} ${(names[r.key] ?? r.label).padEnd(24)}${r.qty == null ? " ".repeat(10) : money(r.qty).padStart(10)}${(r.price == null ? "" : money(r.price)).padStart(12)}${money(r.amount).padStart(14)}`;
    const y = slip.year;
    const small = iso => iso.slice(8) + "." + iso.slice(5, 7) + "." + iso.slice(2, 4);
    const total = slip.pension + slip.unemployment + slip.after.reduce((t, a) => t + a.amount, 0);
    return page(`<pre style="font:8.5pt monospace">HYVINVOINTIALUE TESTI                      ANSIOERITTELY/
                                           PALKKATODISTUS
${shown(hide, "payDate", `                                           Maksupvm ${fiDate(slip.payDate)}`)}
${shown(hide, "period", `                                           Palkkakausi ${fiDate(slip.start)} - ${fiDate(slip.end)}`)}

   Verotiedot palkka: Perus-% 21.50 Lisä-% 39.00         Raja        43884.00 e
   Kertymä alkaen             01.02.2026 Ansio         17630.88 e

Ajalta    Selite                    Yksiköt     A-hinta      Maks/Pid
${rows.map(line).join("\n")}

HENKILÖ YHTEENSÄ MAKSUPÄIVÄNÄ:                             e
=======================================================================
Rahapalkka                                           ${money(slip.cash)}
Ennakonpidätys                                       ${money(slip.tax)}
Pidätykset                                           ${money(total)}
Maksettava yhteensä                                  ${money(slip.paid)}
=======================================================================
${hide.includes("year") ? "" : `PALKKATODISTUS                      ${small(slip.start)}- 01.01.${slip.payDate.slice(2, 4)}-
KERTYMÄTIEDOT                       ${small(slip.end)}   ${small(slip.end)}

Rahapalkka                       ${money(slip.cash).padStart(11)}${money(y.cash).padStart(11)}
Ennakonpidätys                   ${money(slip.tax).padStart(11)}${money(y.tax).padStart(11)}
Palkansaajan eläkemaksu          ${money(slip.pension).padStart(11)}${money(y.pension).padStart(11)}`}</pre>`);
  },
  // Coded rows and totals under headings (the first structure of the app).
  koodirivit(slip, { w, money, hide, change }) {
    const rows = change(ledgerRows(slip, w, { showTaxable: true }));
    const code = { tax: 90000, taxRefund: 90000, taxExtra: 90000, pension: 90010, unemployment: 90020 };
    const list = rows.filter(r => !["cash", "taxable", "net", "paid"].includes(r.key));
    const y = slip.year;
    const amount = key => rows.find(r => r.key === key).amount;
    return page(`<h1>PALKKALASKELMA-PALKKATODISTUS</h1><p>${shown(hide, "period", `Palkkakausi ${slip.payDate.slice(0, 4)}/17 ${fiDate(slip.start)} - ${fiDate(slip.end)}`)}<br>${shown(hide, "payDate", `Maksupäivä ${fiDate(slip.payDate)}`)}<br>Maksetaan ${money(amount("paid"))}<br>KTA 25,07<br>Prosentti1 21,5% Tuloraja 40 000,00€</p>
      <table>${tr(["ERITTELYT", "YKSIKÖT/MÄÄRÄ", "A-HINTA", "YHTEENSÄ"], "b")}${list.map((r, i) => tr([`${code[r.key] ?? 20010 + i * 10} ${r.label}`, r.qty == null ? "" : money(r.qty), r.price == null ? "" : money(r.price), money(r.amount)])).join("")}</table>
      <p>KERTYMÄ PALKKAKAUDELTA<br>Ennakonpid. al. tul ${money(amount("taxable"))}<br>Ennakonpidätys ${money(-slip.tax)}<br>Maksetaan ${money(amount("paid"))}</p>
      ${hide.includes("year") ? "" : `<p>KERTYMÄ VUODEN ALUSTA<br>Ennakonpid. al. tul ${money(y.taxable)}<br>Ennakonpidätys ${money(-y.tax)}</p>`}<p>KERTYMÄ EDELLISELTÄ VUODELTA<br>Ennakonpid.al. tulo ${money(slip.previous)}</p>`);
  },
  // The same report with the income so far, the percentage and the basis of each
  // deduction on its row: "90000 Ennakonpidätys 18 077,71 -1 044,16".
  koodirivitPohja(slip, { w, money, hide, change }) {
    const basis = { tax: [null, slip.year.taxable], pension: [730, slip.taxable], unemployment: [89, slip.taxable] };
    return templates.koodirivit(slip, { w, money, hide, change: rows => change(rows).map(row => basis[row.key] ? { ...row, qty: basis[row.key][0], price: basis[row.key][1] } : row) });
  },
  // A grid where every heading is above its value (SEL model).
  ruudukko(slip, { w, money, hide, change }) {
    const rows = change(ledgerRows(slip, w, { showTaxable: true }));
    const box = items => `<table border="1" style="margin-top:8px"><tr>${items.map(([label, value]) => `<td><small>${label}</small><br>${value}</td>`).join("")}</tr></table>`;
    const list = rows.filter(r => slip.pay.some(p => p.key === r.key) || slip.after.some(p => p.key === r.key) || slip.extra.some(p => p.key === r.key) || slip.benefits.some(p => p.key === r.key));
    const amount = key => rows.find(r => r.key === key).amount;
    const taxes = rows.filter(r => slip.taxes.some(t => t.key === r.key));
    return page(`<h1>PALKKALASKELMA</h1>${box([["Lähettäjä", "Testitehdas Oy"], [shown(hide, "period", "Palkkakausi"), shown(hide, "period", `${fiDate(slip.start)}–${fiDate(slip.end)}`)], [shown(hide, "payDate", "Maksupäivä"), shown(hide, "payDate", fiDate(slip.payDate))]])}
      <br><table>${tr(["Palkkalaji", "aika/määrä", "a'hinta", "euro"], "b")}${list.map((r, i) => tr([`${112 + i} ${r.label}`, r.qty == null ? "" : money(r.qty), r.price == null ? "" : money(r.price), money(r.amount)])).join("")}</table>
      ${box([["Palkka kaudelta", money(amount("taxable"))], ["Työt.vak.maksu", money(amount("unemployment"))], ["Eläkemaksu (TyEL)", money(amount("pension"))], ...taxes.map(r => [r.label, money(r.amount)]), ["Maksetaan tilille", money(amount("paid"))]])}
      ${hide.includes("year") ? "" : box([["Vuoden alusta", "&nbsp;"], ["Rahapalkka", money(slip.year.cash)], ["Enn.pid. al. ansio", money(slip.year.taxable)], ["Ennakonpidätys", money(-slip.year.tax)]])}`);
  },
  // Two columns, details first and the totals on the second page.
  kaksisivuinen(slip, { w, money, hide, change }) {
    const rows = change(ledgerRows(slip, w, { deductionTotal: true }));
    const cut = rows.findIndex(r => r.key === "gross");
    const head = `<table><tr><td><b>${w.title}</b></td><td>${shown(hide, "payDate", `${w.payDate}: ${fiDate(slip.payDate)}`)}</td><td>${shown(hide, "period", `${w.period}: ${fiDate(slip.start)} – ${fiDate(slip.end)}`)}</td></tr></table>`;
    const table = part => `<table>${tr([w.kind, w.now, hide.includes("year") ? "" : w.year], "b")}${part.map(r => tr([r.label, money(r.amount), hide.includes("year") ? "" : money(r.year)], r.bold ? "b" : "")).join("")}</table>`;
    return page(`${head}<br>${table(rows.slice(0, cut))}<div class="break">${head}<br>${table(rows.slice(cut))}</div>`, "body{font-family:Georgia,serif;letter-spacing:.2px}");
  }
};

export function render({ template, slip, lang = "fi", style = "plain", hide = [], tamper = null }) {
  const change = rows => !tamper ? rows : rows.map(row => row.key === tamper.key ? { ...row, amount: row.amount + tamper.cents } : row);
  return templates[template](slip, { w: WORDS[lang], money: printer(style), hide, change });
}
