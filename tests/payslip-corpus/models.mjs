// Public model payslips, typed from the pictures by hand: same labels, order
// and amounts, no names. `truth` was read from the picture by a person's eye,
// not by the reader. Sources are listed in docs/pdf-tuonti.md.
const t = rows => `<table>${rows.map(row => `<tr>${row.map((cell, i) => `<td class="${i ? "r" : ""}">${cell ?? ""}</td>`).join("")}</tr>`).join("")}</table>`;
const doc = (body, css = "") => () => `<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:14mm}body{font:9pt sans-serif}table{border-collapse:collapse;width:100%}td{padding:2px 4px;vertical-align:top}.r{text-align:right}pre{font:8.5pt monospace}${css}</style>${body}`;
const model = (id, system, truth, html, more = {}) => ({ id: `malli / ${id}`, origin: "mallikuva", group: "malli", system, truth, html, ...more });

export const models = [
  model("Netvisor 2023, matkakulut ja liitesivu", "Netvisor",
    { payDate: "2023-03-10", payPeriodStart: "2023-02-01", payPeriodEnd: "2023-02-28", grossPay: 4000, netPay: 3362, ytdTaxableIncome: 4900, cashPay: 4000, withholdingPeriod: -400, withholdingYtd: -955, previousYearTaxableIncome: null },
    doc(`<div style="margin-left:50%"><b>Palkkalaskelma</b> 1 (2)<table border=1><tr><td>Maksupäivä<br><b>10.3.2023</b><td>Palkkakausi<br><b>1.2.2023 - 28.2.2023</b><tr><td>Henkilötunnus<td>Ammattinimike<br><b>työntekijä</b><tr><td>Maksetaan tilille<td>Työsuhteen aloituspäivä<br><b>1.4.2021</b><tr><td>Käytettävissä olevat lomapäivät<br><b>10</b><td>Uusi lomapäivien kertymä<br><b>27,5</b><tr><td colspan=2>Verokorttitiedot<br><b>0 - 25000 &nbsp; &nbsp; 10,0 %<br>&gt; 25000 &nbsp; &nbsp; 15,0 %</b></table></div>
      ${t([["", "Määrä", "Yksikköhinta", "Palkkajaksolla", "Vuoden alusta"], ["Palkka", "", "", "4 000,00 €", "4 900,00 €"], ["RAHAPALKKA", "", "", "4 000,00 €", "4 900,00 €"], ["BRUTTOPALKKA", "", "", "4 000,00 €", "4 900,00 €"],
        ["Työeläkemaksu", "0,0715", "4 000,00", "286,00 €", "359,29 €"], ["Työttömyysvakuutusmaksu", "0,015", "4 000,00", "60,00 €", "75,38 €"], ["ENNAKONPIDÄTYS", "0,1", "4 000,00", "400,00 €", "955,00 €"], ["NETTOPALKKA", "", "", "3 254,00 €", "3 535,33 €"],
        ["Kokopäiväraha", "1", "48,00", "48,00 €", "48,00 €"], ["Matkaliput", "1", "60,00", "60,00 €", "60,00 €"], ["Helsinki-Tampere-Helsinki"], ["MAKSETAAN", "", "", "3 362,00 €", "3 643,33 €"]])}
      <div style="break-before:page"><b>Palkkalaskelma</b> 2 (2)<table border=1 style="width:50%"><tr><td>Maksupäivä<br><b>10.3.2023</b><td>Palkkakausi<br><b>1.2.2023 - 28.2.2023</b></table>
      ${t([["Työaikakirjaukset:"], ["01. Normaali tuntityö", "", "150,00 h"], ["Työaikakirjaukset yhteensä", "", "150,00 h"], ["Päivärahat:"], ["palkanlaskenta.matkalasku.<br>päivärahat", "1,00 kpl", "48,00 €"], ["Päivärahat yhteensä", "", "48,00 €"], ["Muut kulut:"], ["Matkaliput", "1,00 kpl", "60,00 €"], ["Helsinki-Tampere-Helsinki"], ["Muut kulut yhteensä", "", "60,00 €"]])}</div>`)),
  model("Netvisor 2019, puhelinetu ja jäsenmaksu", "Netvisor",
    { payDate: "2019-02-28", payPeriodStart: "2019-02-01", payPeriodEnd: "2019-02-28", grossPay: 4020, netPay: 2816.11, ytdTaxableIncome: 8040, cashPay: 4000, withholdingPeriod: -804, withholdingYtd: -1608, previousYearTaxableIncome: null },
    doc(`<table><tr><td><h2>PALKKALASKELMA</h2><td><small>MAKSUPÄIVÄ</small><br>28.2.2019<td><small>PALKKAKAUSI</small><br>1.2.2019 - 28.2.2019<tr><td>Palkansaaja<td>Maksetaan<td><big>2 816,11 €</big></table><b>PALKKAERITTELY</b>
      ${t([["SELITE", "MÄÄRÄ", "A-HINTA", "SUMMA (EUR)", "VUODEN ALUSTA"], ["Palkka", "", "", "4 000,00 €", "8 000,00 €"], ["Rahapalkka", "", "", "4 000,00 €", "8 000,00 €"], ["Matkapuhelinetu", "", "", "20,00 €", "40,00 €"], ["Bruttopalkka", "", "", "4 020,00 €", "8 040,00 €"],
        ["Työeläkemaksu", "0,0675", "4 020,00", "271,35 €", "542,70 €"], ["Työttömyysvakuutusmaksu", "0,015", "4 020,00", "60,30 €", "120,60 €"], ["Ennakonpidätys", "0,2", "4 020,00", "804,00 €", "1 608,00 €"], ["Nettopalkka", "", "", "2 864,35 €", "5 728,70 €"], ["Ay-jäsenmaksu", "", "", "48,24 €", "96,48 €"], ["Maksetaan", "", "", "2 816,11 €", "5 632,22 €"]])}
      <b>VEROKORTTITIEDOT</b>${t([["Alkupäivämäärä", "1.1.2019"], ["Perusprosentin tuloraja", "0 - 40000"], ["Perusprosentti", "20,0"], ["Lisäprosentin tuloraja", "&gt; 40000"], ["Lisäprosentti", "40,0"]])}<b>TYÖSUHDETIEDOT</b>${t([["Maksetaan tilille", "FI00"], ["Ammattinimike", "Työläinen"], ["Työsuhteen aloituspäivä", "1.8.2016"], ["Uusi lomapäivien kertymä", "25"]])}`)),
  ...[["kuvan päivillä", "2010-07-15", "15.7.2010", true], ["maksupäivä samana vuonna", "2009-07-15", "15.7.2009", false]].map(([name, iso, date, mustAsk]) =>
    model(`Asteri, yhdistetty laskelma, ${name}`, "Asteri",
      { payDate: iso, payPeriodStart: "2009-07-01", payPeriodEnd: "2009-07-30", grossPay: 2200, netPay: 1737.14, ytdTaxableIncome: 12161.6, cashPay: 2200, withholdingPeriod: -341.86, withholdingYtd: -3438.29, previousYearTaxableIncome: null },
      doc(`<table><tr><td>Malliyritys<td class=r>10.11.2009<br><big>PALKKALASKELMA</big></table><table border=1><tr><td>Tehtävänimike<td>Sihteeri<td>Pankki<td>Testi<td>Palkkajakso<td><b>1.7.-30.7.2009</b><tr><td>Osasto<td><td>Tili<td><td>Maksupäivä<td>${date}<tr><td>Työsuhde alkoi<td>1.8.1990<td>Pm-kerta<td>07 heinäkuu 2009<td>Kiinteäpalkka<td>2200,00<tr><td><td><td><td><td>Tuntipalkka<td>13,16</table>
        ${t([["<b>Rahapalkka:</b>"], ["&nbsp; kiinteä palkka", "1 *", "2200,00 =", "2200,00", ""], ["&nbsp; Rahapalkka", "", "", "2200,00", "2200,00"], ["&nbsp;"], ["<b>Ennakonpidätyksen alainen tulo</b>", "", "", "2200,00", ""], ["<b>Ennakonpidätys</b>", "", "", "", "-341,86"]])}
        Ennakonpidätys sisältää sairausvakuutuksen päivärahamaksua 0,7 prosenttia 2 200,00 euron tulosta eli 15,40 euroa.
        ${t([["<b>Vähennykset:</b>"], ["&nbsp; tt-tyel", "0,043 *", "2200,00 =", "94,60", ""], ["&nbsp; tyött.vak.", "0,002 *", "2200,00 =", "4,40", ""], ["&nbsp; ay-maksu", "0,01 *", "2200,00 =", "22,00", "-121,00"], ["<b>MAKSETAAN EURO</b>", "", "", "", "<b>1737,14</b>"]])}
        <b>Kertymätiedot vuoden alusta:</b><table border=1><tr><td>Rahapalkka<td class=r>12101,60<td>Luontoisedut<td class=r>60,00<td>Ennen ep:tä toim. väh.<td class=r>0,00<tr><td>Ep:n alainen palkka<td class=r>12161,60<td>Ennakonpidätys<td class=r>3 438,29<td>Korvaukset<td class=r>1028,25<tr><td>Vähennettävät erät<td class=r>581,77<td>Palkansaajalle maksettu<td class=r>9 109,79<td><td></table>
        ENNAKONPIDÄTYS ON LASKETTU PORTAIKKOVEROKORTIN MUKAAN Kerryttäminen aloitettu 1.4.2009
        ${t([["ALARAJA-", "YLÄRAJA", "%", "KERTYMÄ", "ENNAKONPIDÄTYS"], ["0,00 -", "34500,00", "25,0 %", "5600,00", "1400,00"], ["Aiempi tulo", "", "", ":", "3400,00"], ["Kumulatiivinen ennakonpidätys", "", "", ":", "1400,00"], ["Aiemmin suoritettu ennakonpidätys", "", "", ":", "1058,14"], ["Suoritettu ennakonpidätys EURO", "", "", ":", "341,86"]])}`, "body{font-family:serif}"), { mustAsk })),
  model("Palkka.fi, esikatselu ilman veroa", "Palkka.fi",
    { payDate: "2022-05-14", payPeriodStart: "2022-05-14", payPeriodEnd: "2022-05-14", grossPay: 63, netPay: 57.55, ytdTaxableIncome: 63, cashPay: 63, withholdingPeriod: null, withholdingYtd: null, previousYearTaxableIncome: 54 },
    doc(`<h2>Palkkalaskelma</h2><table><tr><td>Henkilötunnus<td><td>Palkkakausi<td>14.05.2022 - 14.05.2022<td>Ennakonpidätystiedot<td>Verokortti palkkaa varten<tr><td>Tilinumero<td><td>Palkanmaksupäivä<td>14.5.2022<td><td>1,5, 28,5, 14260,00</table>
      ${t([["Palkkalaji", "Prosentti (0,000%)", "Määrä (kpl / tunti / km)", "Yksikköhinta (0,00€)", "Yhteensä (0,00€)"], ["Tuntipalkka", "", "7,00", "9,00", "63,00"], ["Työeläkemaksu (Elo)", "", "", "", "-4,50"], ["Työttömyysvakuutusmaksu", "", "", "", "-0,95"], ["Nettopalkka", "", "", "", "57,55"]])}
      <div style="display:flex;gap:30px"><div style="flex:1">Lisätiedot palkkakaudesta${t([["Palkkalaji", "Yhteensä"], ["Rahapalkka", "63,00"], ["Ennakonpid. alainen ansio", "63,00"], ["Muut vähennykset", "-5,45"], ["Päivärahamaksu enintään 0,74", ""]])}</div>
      <div style="flex:1">Kaikki vuoden 2022 maksupäivien palkat${t([["Palkkalaji", "Yhteensä"], ["Rahapalkka", "63,00"], ["Ennakonpid. alainen ansio", "63,00"], ["Työeläkemaksu", "-4,50"], ["Työttömyysvakuutusmaksu", "-0,95"]])}</div></div>
      <div style="width:48%">Edellinen vuosi${t([["Palkkalaji", "Yhteensä"], ["Ennakonpid. alainen ansio", "54,00"]])}</div>`)),
  // The year total on this one is the salary in money and starts from January;
  // "Kertymä alkaen 01.02.2022" is the tax card's own total.
  model("Monetra, ansioerittely ja palkkatodistus", "Monetra (hyvinvointialue)",
    { payDate: "2022-08-15", payPeriodStart: "2022-08-01", payPeriodEnd: "2022-08-31", grossPay: 2468.58, netPay: 1697.16, ytdTaxableIncome: null, cashPay: 2468.58, withholdingPeriod: -530.74, withholdingYtd: -4267.97, previousYearTaxableIncome: null },
    doc(`<pre>
     HYVINVOINTIALUE                           ANSIOERITTELY/
                                               PALKKATODISTUS
                                               Maksupvm 15.08.2022
   Verotiedot palkka: Perus-% 21.50 Lisä-% 39.00         Raja        43884.00 e
   Kertymä alkaen             01.02.2022 Ansio         17630.88 e
   Palvelussuhteen alkupvm    19.03.2018
   Palvelujakson kesto        Nimike         Peruspalkka            PalvLis Tuntip
   31.08.2020-          A 1 NIMIKE           2784.86                      1 17.60
   Keskimääräinen työaika-% 2021-2022 100,00 %

   Ajalta    Selite                 Yksiköt      Kerroin    A-hinta     Maks/Pid
   0108-3108 Tehtäväkoht palkk                    100.00    2784.86      2784.86
   0108-3108 OSITTAINEN VIRKAVAP          31      100.00    2784.86      -572.29
   0108-3108 Työkokemuslisä                1      100.00      83.55        83.55
   0108-3108 OSITTAINEN VIRKAVAP          31      100.00      83.55       -17.17
   0407-2407 Lomapalkan vähenn            21                  73.51     -1543.71
   0407-2407 Lomap. keskim ta%            21    100.0000      73.51      1543.71
   0407-2407 Vuosilomalisä                21       12.28      73.51       189.63
   0108-3108 Veronal ans yht                                             2468.58
   0108-3108 Vero yhteensä                                                530.74
   0108-3108 Tehy/Sttk ay-m               41        1.100     2468.6       27.15
   0108-3108 Eläkevak.maksu                          7.15    2468.58      176.50
   0108-3108 Tyött vak maksu                         1.50    2468.58       37.03
   0108-3108 Maksettava yht                                              1697.16

   HENKILÖ YHTEENSÄ MAKSUPÄIVÄNÄ:                             e
   =======================================================================
   Rahapalkka                                           2468.58
   Ennakonpidätys                                        530.74
   Pidätykset                                            240.68
   Maksettava yhteensä                                  1697.16
   =======================================================================
   PALKKATODISTUS                      01.08.22- 01.01.22- 01.11.21- 01.01.21-
   KERTYMÄTIEDOT                       31.08.22  31.08.22  31.08.22  31.12.21

   Rahapalkka                          2454.50  19851.06  25216.90  33079.75
   Lomaraha                               0.00   1367.40   1367.40   1273.80
   Ennakonpidätys                       527.71   4267.97   5421.63   7112.15
   Palkansaajan eläkemaksu              175.49   1419.34   1803.00   2365.22</pre>`), { mustAsk: true }),
  // A recovered overpayment: two calculations on one print, nothing is paid.
  model("Hyvinvointialue, takaisinperintä", "Monetra (hyvinvointialue)",
    { payDate: "2023-03-15", payPeriodStart: null, payPeriodEnd: null, grossPay: null, netPay: 0, ytdTaxableIncome: null },
    doc(`<pre>
PALKKALASKELMA
Ajalta         Selite               Yksiköt   Kerroin   A-hinta   Maks/Pid
0101-310123    Teht.koht. palkka      -0.00         0         0    1137.88
0101-310123    Teht.koht. palkka      -0.00    100.00   2275.76   -2275.76
0103-310323    Veronal.ans.yht.                                   -2550.35
0103-310323    Ennakonpid. yht.                                    -242.28
0103-310323    JuEL/eläkem TT                    8.65  -2550.35    -220.61
0103-310323    Tyött.vak.maksu                   1.50  -2550.35     -38.26
0103-310323    Rästi                                               2048.73
0103-310323    Teht.koht. palkka                50.00   2275.76    1137.88
0103-310323    Veronal.ans.yht.                                    3704.25
0103-310323    Ennakonpid. yht.                                     351.90
0103-310323    JuEL/eläkem TT                    8.65   3704.25     320.42
0103-310323    Tyött.vak.maksu                   1.50   3704.25      55.56
0103-310323    Rästin oik./autom                                  -2976.37

Rästi 841.65

HENKILÖ YHTEENSÄ MAKSUPÄIVÄNÄ: 15.03.2023
Rahapalkka                              1153.90
Pidätykset                               116.64
Maksettava yhteensä                        0.00</pre>`), { mustAsk: true }),
  // A certificate for an authority. It has no pay date and no paid amount.
  model("Procountor, palkkatodistus", "Procountor",
    { payDate: null, payPeriodStart: "2015-04-01", payPeriodEnd: "2015-04-30", grossPay: 2270, netPay: null, ytdTaxableIncome: 2270 },
    doc(`<h2>Paycheck</h2>${t([["Employment started", "01.04.2014"], ["Employment ended", "30.04.2016"]])}<b>Salary info</b>
      ${t([["Type / From period", "Accumulation from the previous<br>calendar year (2014)", "Accumulation from the current<br>calendar year (2015)", "Salary during the last payment<br>period (01.04.2015 - 30.04.2015)"], ["Salary subject to withholding", "0,00 €", "2 270,00 €", "2 270,00 €"], ["Holiday pay", "0,00 €", "0,00 €", "0,00 €"], ["Submitted tax withholding", "0,00 €", "-408,60 €", "-408,60 €"], ["Proportion of daily allowances of withholdings", "0,00 €", "-17,71 €", "-17,71 €"]])}
      ${t([["Date", "20.08.2015"]])}`), { mustAsk: true })
];
