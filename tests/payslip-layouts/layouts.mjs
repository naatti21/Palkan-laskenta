// Synthetic payslips in the structures that Finnish payroll systems use. The
// structures follow public guides (see docs/pdf-tuonti.md); every person,
// employer and amount is invented. `outcome` says what the app must do:
//   saved   = every core value is read and the amounts add up, so it may save
//   review  = the app must ask; a prefilled value must still be right
//             `uncertain` lists the core values it has to show
//   unknown = not a payslip, or nothing to read
const R = { right: true };
const right = (x, text, more = {}) => [x, text, { ...R, ...more }];

// Label on the left, amount columns right-aligned at the given x positions.
function table(startY, columns, rows, step = 13) {
  return rows.map(([label, ...values], i) => [startY - i * step, [50, label],
    ...values.map((value, c) => value == null ? null : right(columns[c], value)).filter(Boolean)]);
}

// Shared parts of the short layouts at the end of the list.
const head = (d="15.5.2026", a="1.4.2026", b="30.4.2026")=> [[800, [50, "Palkkalaskelma"]], [780, [50, "Maksupäivä"], [150, d]], [767, [50, "Palkkakausi"], [150, `${a} - ${b}`]]];
const april = {payDate: "2026-05-15", payPeriodStart: "2026-04-01", payPeriodEnd: "2026-04-30", grossPay: 3000, netPay: 2200, ytdTaxableIncome: 15000};
const deductions = [["Ennakonpidätys", "-554,30"], ["Työeläkemaksu", "-219,00"], ["Työttömyysvakuutusmaksu", "-26,70"]];

export const layouts = [
  {
    name: "kuukausipalkka, sarakkeet palkkakausi ja vuoden alusta",
    outcome: "saved",
    expected: { payDate: "2026-05-29", payPeriodStart: "2026-05-01", payPeriodEnd: "2026-05-31", grossPay: 3120, netPay: 2208.22, ytdTaxableIncome: 15480 },
    pages: [[
      [800, [50, "Esimerkki Oy"], [330, "PALKKALASKELMA", { size: 13 }]],
      [780, [330, "Maksupäivä"], [440, "29.5.2026"]],
      [767, [330, "Palkkakausi"], [440, "1.5.2026 - 31.5.2026"]],
      [754, [330, "Ammattinimike"], [440, "Asiantuntija"]],
      [741, [330, "Maksetaan tilille"], [440, "FI00 0000 0000 0000 00"]],
      [728, [330, "Työsuhteen aloituspäivä"], [440, "1.2.2020"]],
      [690, [50, "Verokortti: Perusprosentti 20,00 % Lisäprosentti 38,00 % Tuloraja 41 000,00"]],
      [660, [50, "Palkkalaji"], right(300, "Määrä"), right(370, "á-hinta"), right(450, "Palkkakausi"), right(540, "Vuoden alusta")],
      ...table(640, [300, 370, 450, 540], [
        ["Kuukausipalkka", "1,00", "3 100,00", "3 100,00", "15 380,00"],
        ["Rahapalkka", null, null, "3 100,00", "15 380,00"],
        ["Puhelinetu", null, "20,00", "20,00", "100,00"],
        ["Bruttopalkka", null, null, "3 120,00", "15 480,00"],
        ["Työntekijän eläkevakuutusmaksu", "7,30 %", null, "-227,76", "-1 130,04"],
        ["Työntekijän työttömyysvakuutusmaksu", "0,89 %", null, "-27,77", "-137,77"],
        ["Ennakonpidätys", "20,00 %", null, "-624,00", "-3 096,00"],
        ["Nettopalkka", null, null, "2 220,47", "11 016,19"],
        ["Ammattiyhdistyksen jäsenmaksu", null, null, "-12,25", "-61,25"],
        ["Maksetaan", null, null, "2 208,22", "10 954,94"]
      ])
    ]]
  },
  {
    name: "verottomat korvaukset nostavat maksettavan nettoa suuremmaksi",
    // "Kertymä" alone does not tell from which day it counts.
    outcome: "review",
    uncertain: ["ytdTaxableIncome"],
    expected: { payDate: "2026-03-31", payPeriodStart: "2026-03-01", payPeriodEnd: "2026-03-31", grossPay: 2850, netPay: 2170.58, ytdTaxableIncome: 8550 },
    pages: [[
      [800, [50, "Mallifirma Oy"], [330, "Palkkalaskelma", { size: 13 }]],
      [780, [50, "Palkansaaja: Malli Henkilö"], [330, "Maksupäivä:"], [440, "31.3.2026"]],
      [767, [330, "Palkkakausi:"], [440, "1.3.2026 – 31.3.2026"]],
      [700, [50, "Selite"], right(300, "Määrä"), right(370, "Hinta"), right(450, "Kausi"), right(540, "Kertymä")],
      ...table(680, [300, 370, 450, 540], [
        ["Kuukausipalkka", null, null, "2 850,00", "8 550,00"],
        ["Bruttopalkka", null, null, "2 850,00", "8 550,00"],
        ["Ennakonpidätys", "18,00", null, "-513,00", "-1 539,00"],
        ["Työeläkemaksu", "7,30", null, "-208,05", "-624,15"],
        ["Työttömyysvakuutusmaksu", "0,89", null, "-25,37", "-76,11"],
        ["Nettopalkka", null, null, "2 103,58", "6 310,74"],
        ["Kilometrikorvaus", "100,00", "0,67", "67,00", "67,00"],
        ["Maksetaan", null, null, "2 170,58", "6 377,74"]
      ])
    ]]
  },
  {
    name: "julkinen sektori, desimaalipiste ja todistuksen neljä kertymäsaraketta",
    outcome: "review",
    expected: { payDate: "2026-08-14", payPeriodStart: "2026-08-01", payPeriodEnd: "2026-08-31", grossPay: 2468.58, netPay: 1697.16, ytdTaxableIncome: 19851.06 },
    pages: [[
      [800, [50, "MALLI HYVINVOINTIALUE"], [330, "ANSIOERITTELY/"]],
      [788, [330, "PALKKATODISTUS"]],
      [776, [330, "Maksupvm 14.08.2026"]],
      [740, [50, "Verotiedot palkka: Perus-% 21.50 Lisä-% 39.00"], [330, "Raja"], right(450, "43884.00 e")],
      [728, [50, "Kertymä alkaen"], [170, "01.02.2026 Ansio"], right(330, "17630.88 e")],
      [716, [50, "Palvelussuhteen alkupvm"], [170, "19.03.2018"]],
      [690, [50, "Ajalta"], [110, "Selite"], right(330, "Yksiköt"), right(390, "Kerroin"), right(460, "A-hinta"), right(540, "Maks/Pid")],
      [678, [50, "0108-3108"], [110, "Tehtäväkoht palkk"], right(390, "100.00"), right(460, "2784.86"), right(540, "2784.86")],
      [666, [50, "0108-3108"], [110, "OSITTAINEN VIRKAVAP"], right(330, "31"), right(390, "100.00"), right(460, "2784.86"), right(540, "-572.29")],
      [654, [50, "0108-3108"], [110, "Työkokemuslisä"], right(330, "1"), right(390, "100.00"), right(460, "83.55"), right(540, "66.38")],
      [642, [50, "0407-2407"], [110, "Vuosilomalisä"], right(330, "21"), right(390, "12.28"), right(460, "73.51"), right(540, "189.63")],
      [630, [50, "0108-3108"], [110, "Veronal ans yht"], right(540, "2468.58")],
      [618, [50, "0108-3108"], [110, "Vero yhteensä"], right(540, "530.74")],
      [606, [50, "0108-3108"], [110, "Ay-maksu"], right(330, "41"), right(390, "1.100"), right(460, "2468.6"), right(540, "27.15")],
      [594, [50, "0108-3108"], [110, "Eläkevak.maksu"], right(390, "7.15"), right(460, "2468.58"), right(540, "176.50")],
      [582, [50, "0108-3108"], [110, "Tyött vak maksu"], right(390, "1.50"), right(460, "2468.58"), right(540, "37.03")],
      [570, [50, "0108-3108"], [110, "Maksettava yht"], right(540, "1697.16")],
      [540, [50, "HENKILÖ YHTEENSÄ MAKSUPÄIVÄNÄ:"]],
      ...table(516, [330], [["Rahapalkka", "2468.58"], ["Ennakonpidätys", "530.74"], ["Pidätykset", "240.68"], ["Maksettava yhteensä", "1697.16"]], 12),
      [444, [50, "PALKKATODISTUS"], right(300, "01.08.26-"), right(380, "01.01.26-"), right(460, "01.11.25-"), right(540, "01.01.25-")],
      [432, [50, "KERTYMÄTIEDOT"], right(300, "31.08.26"), right(380, "31.08.26"), right(460, "31.08.26"), right(540, "31.12.25")],
      ...table(410, [300, 380, 460, 540], [
        ["Rahapalkka", "2468.58", "19851.06", "25216.90", "33079.75"],
        ["Lomaraha", "0.00", "1367.40", "1367.40", "1273.80"],
        ["Ennakonpidätys", "530.74", "4267.97", "5421.63", "7112.15"],
        ["Palkansaajan eläkemaksu", "176.50", "1419.34", "1803.00", "2365.22"]
      ], 12)
    ]]
  },
  {
    name: "ruudukko, otsikko arvon yläpuolella",
    outcome: "saved",
    expected: { payDate: "2026-01-30", payPeriodStart: "2026-01-01", payPeriodEnd: "2026-01-31", grossPay: 2612.4, netPay: 1895.47, ytdTaxableIncome: 2612.4 },
    pages: [[
      [805, [50, "PALKKALASKELMA", { size: 13 }]],
      [780, [50, "Lähettäjä"], [250, "Palkkakausi"], [380, "Maksupäivä"], [470, "Työsuhde alk."]],
      [767, [50, "Mallitehdas Oy"], [250, "1.1.2026–31.1.2026"], [380, "30.1.2026"], [470, "15.6.2005"]],
      [740, [50, "Vastaanottaja"], [250, "Henkilö"], [380, "Verokortti"], [470, "Tilinumero"]],
      [727, [50, "Malli Henkilö"], [250, "130"], [380, "18,00 raja 35 000"], [470, "FI00 0000"]],
      [690, [50, "Palkkalaji"], [250, "aika/määrä"], [380, "a'hinta"], [470, "euro"]],
      [677, [50, "112 tuntipalkka"], [250, "152,00"], [380, "15,20"], [470, "2 310,40"]],
      [664, [50, "114 sunnuntailisä"], [250, "16,00"], [380, "15,20"], [470, "243,20"]],
      [651, [50, "115 iltalisä"], [250, "42,00"], [380, "1,40"], [470, "58,80"]],
      [600, [50, "Palkka kaudelta"], [135, "Ennakonpidätys"], [220, "Työt.vak.maksu"], [305, "Eläkemaksu (TyEL)"], [395, "Ay-jäsenmaksu"], [475, "Maksetaan tilille"]],
      [588, [50, "2 612,40"], [135, "470,23"], [220, "23,25"], [305, "190,71"], [395, "32,74"], [475, "1 895,47"]],
      [560, [50, "Vuoden alusta"], [135, "Rahapalkka"], [220, "Enn.pid.al. ansio"], [305, "Ennakonpidätys"], [395, "Ay-jäsenmaksu"]],
      [548, [135, "2 612,40"], [220, "2 612,40"], [305, "470,23"], [395, "32,74"]],
      [520, [50, "Edellinen vuosi"], [220, "Enn.pid.al. ansio"]],
      [508, [220, "31 402,11"]]
    ]]
  },
  {
    name: "pienen työnantajan lomake ilman vuoden kertymää",
    outcome: "review",
    missing: ["ytdTaxableIncome"],
    expected: { payDate: "2026-09-15", payPeriodStart: "2026-08-01", payPeriodEnd: "2026-08-31", grossPay: 2750, netPay: 2002.27 },
    pages: [[
      [800, [50, "PALKKALASKELMA – KUUKAUSIPALKKA", { size: 13 }]],
      [770, [50, "Työnantaja: Malliyritys Tmi"]],
      [757, [50, "Työntekijä: Malli Henkilö"]],
      [744, [50, "Palkkajakso: 1.8.2026–31.8.2026"]],
      ...table(710, [500], [
        ["Peruspalkka (brutto)", "2 600,00 €"],
        ["Ylityöt ja lisät", "150,00 €"],
        ["BRUTTOPALKKA YHTEENSÄ", "2 750,00 €"],
        ["Työntekijän työeläkemaksu (7,30 %)", "200,75 €"],
        ["Työttömyysvakuutusmaksu (0,89 %)", "24,48 €"],
        ["Ennakonpidätys (19,00 %)", "522,50 €"],
        ["Vähennykset yhteensä", "747,73 €"],
        ["NETTOPALKKA (maksetaan tilille)", "2 002,27 €"]
      ]),
      [590, [50, "Maksupäivä: 15.9.2026"]],
      [577, [50, "Tilinumero: FI00 0000 0000 0000 00"]]
    ]]
  },
  {
    name: "ruotsinkielinen laskelma",
    outcome: "saved",
    expected: { payDate: "2026-06-15", payPeriodStart: "2026-05-01", payPeriodEnd: "2026-05-31", grossPay: 3400, netPay: 2373.54, ytdTaxableIncome: 17000 },
    pages: [[
      [800, [50, "Exempel Ab"], [330, "LÖNESPECIFIKATION", { size: 13 }]],
      [780, [330, "Betalningsdag"], [440, "15.6.2026"]],
      [767, [330, "Löneperiod"], [440, "1.5.2026 - 31.5.2026"]],
      [700, [50, "Löneart"], right(450, "Löneperiod"), right(540, "Från årets början")],
      ...table(680, [450, 540], [
        ["Månadslön", "3 400,00", "17 000,00"],
        ["Bruttolön", "3 400,00", "17 000,00"],
        ["Förskottsinnehållning", "-748,00", "-3 740,00"],
        ["Arbetstagarens pensionsavgift", "-248,20", "-1 241,00"],
        ["Arbetslöshetsförsäkringspremie", "-30,26", "-151,30"],
        ["Nettolön", "2 373,54", "11 867,70"],
        ["Betalas", "2 373,54", "11 867,70"]
      ])
    ]]
  },
  {
    name: "englanninkielinen laskelma",
    outcome: "saved",
    expected: { payDate: "2026-04-30", payPeriodStart: "2026-04-01", payPeriodEnd: "2026-04-30", grossPay: 4200, netPay: 2762.02, ytdTaxableIncome: 16800 },
    pages: [[
      [800, [50, "Sample Ltd"], [330, "PAYSLIP", { size: 13 }]],
      [780, [330, "Payment date"], [440, "30.4.2026"]],
      [767, [330, "Pay period"], [440, "1.4.2026 - 30.4.2026"]],
      [700, [50, "Description"], right(450, "Pay period"), right(540, "Year to date")],
      ...table(680, [450, 540], [
        ["Monthly salary", "4,200.00", "16,800.00"],
        ["Gross pay", "4,200.00", "16,800.00"],
        ["Withholding tax", "-1,094.00", "-4,376.00"],
        ["Pension contribution", "-306.60", "-1,226.40"],
        ["Unemployment insurance contribution", "-37.38", "-149.52"],
        ["Net pay", "2,762.02", "11,048.08"],
        ["To be paid", "2,762.02", "11,048.08"]
      ])
    ]]
  },
  {
    name: "tuntipalkka, lyhyet päivämäärät ja miinus luvun perässä",
    outcome: "saved",
    expected: { payDate: "2026-03-20", payPeriodStart: "2026-03-01", payPeriodEnd: "2026-03-15", grossPay: 1386.4, netPay: 1050.43, ytdTaxableIncome: 7214.9 },
    pages: [[
      [800, [50, "Mallirakennus Oy"], [330, "Palkkaerittely", { size: 13 }]],
      [780, [50, "Palkanmaksukausi"], [170, "1.–15.3.26"], [330, "Palkanmaksupäivä"], [440, "20.3.26"]],
      [740, [50, "Laji"], right(300, "Tunnit"), right(370, "€/h"), right(450, "Yhteensä")],
      ...table(726, [300, 370, 450], [
        ["Aikapalkka", "80,00", "16,50", "1.320,00"],
        ["Matka-ajan palkka", "4,00", "16,60", "66,40"],
        ["Ennakonpidätys", "16,00 %", null, "222,42-"],
        ["TyEL", "7,30 %", null, "101,21-"],
        ["Työttömyysvakuutus", "0,89 %", null, "12,34-"],
        ["Palkka yhteensä", null, null, "1.386,40"],
        ["Vähennykset yhteensä", null, null, "335,97-"],
        ["Maksetaan", null, null, "1.050,43"]
      ]),
      [590, [50, "Veronalainen tulo vuoden alusta"], right(450, "7.214,90")],
      [577, [50, "Ennakonpidätys vuoden alusta"], right(450, "1.154,38")]
    ]]
  },
  {
    name: "kertymät omassa osiossaan",
    outcome: "saved",
    expected: { payDate: "2026-10-15", payPeriodStart: "2026-09-01", payPeriodEnd: "2026-09-30", grossPay: 2980.5, netPay: 2081.29, ytdTaxableIncome: 27310.75 },
    pages: [[
      [800, [50, "Palkkalaskelma", { size: 13 }], [400, "Sivu 1/1"]],
      [780, [50, "Maksupäivä 15.10.2026"], [250, "Palkkakausi 1.9.2026-30.9.2026"]],
      ...table(740, [500], [
        ["Kuukausipalkka", "2 800,00"], ["Provisio", "180,50"],
        ["Ennakonpidätyksen alainen palkka", "2 980,50"],
        ["Ennakonpidätys 22,00 %", "655,71"], ["Työeläkevakuutusmaksu 7,30 %", "217,58"],
        ["Työttömyysvakuutusmaksu 0,87 %", "25,92"], ["Maksettava", "2 081,29"]
      ]),
      [620, [50, "Kertymä vuoden alusta"]],
      ...table(606, [500], [
        ["Ennakonpidätyksen alainen palkka", "27 310,75"], ["Ennakonpidätys", "6 008,37"], ["Työeläkevakuutusmaksu", "1 993,68"]
      ])
    ]]
  },
  {
    name: "kaksi sivua, yhteenveto toisella sivulla",
    outcome: "saved",
    expected: { payDate: "2026-07-10", payPeriodStart: "2026-06-15", payPeriodEnd: "2026-06-28", grossPay: 1984.2, netPay: 1432.63, ytdTaxableIncome: 24118.6 },
    pages: [
      [
        [800, [50, "PALKKALASKELMA", { size: 13 }], [450, "1 (2)"]],
        [780, [50, "Palkkajakso"], [150, "15.6.2026 - 28.6.2026"]],
        [767, [50, "Maksupäivä"], [150, "10.7.2026"]],
        ...table(730, [300, 370, 500], Array.from({ length: 14 }, (_, i) => [`${15 + i}.6. Tuntipalkka`, "8,00", "17,7161", i < 12 ? "141,73" : "141,72"]))
      ],
      [
        [800, [50, "PALKKALASKELMA", { size: 13 }], [450, "2 (2)"]],
        [770, [50, "Yhteenveto"], right(420, "Palkkajakso"), right(520, "Vuosi")],
        ...table(750, [420, 520], [
          ["Veronalaiset ansiot yhteensä", "1 984,20", "24 118,60"],
          ["Ennakonpidätys", "357,16", "4 341,35"],
          ["Eläkemaksu", "144,85", "1 760,66"],
          ["Työttömyysvak.maksu", "17,66", "214,66"],
          ["Jäsenmaksu", "31,90", "385,90"],
          ["Maksetaan tilille", "1 432,63", "17 416,03"]
        ])
      ]
    ]
  },
  {
    name: "merkit piirretty yksitellen ja perusviivat eri korkeuksilla",
    outcome: "saved",
    expected: { payDate: "2026-02-27", payPeriodStart: "2026-02-01", payPeriodEnd: "2026-02-28", grossPay: 2500, netPay: 1845.25, ytdTaxableIncome: 5000 },
    pages: [[
      [801, [50, "Palkkalaskelma", { size: 13 }]],
      [781, [50, "Maksupäivä", { split: true }], [150, "27.2.2026", { split: true, dy: -1.2 }]],
      [765, [50, "Palkkakausi", { split: true }], [150, "1.2.2026 - 28.2.2026", { split: true, dy: 1.3 }]],
      [721, right(420, "Kausi"), right(520, "Vuoden alusta")],
      ...[["Bruttopalkka", "2 500,00", "5 000,00"], ["Ennakonpidätys", "-450,00", "-900,00"], ["Työeläkemaksu", "-182,50", "-365,00"],
        ["Työttömyysvakuutusmaksu", "-22,25", "-44,50"], ["Maksetaan", "1 845,25", "3 690,50"]].map(([label, a, b], i) =>
        [701 - i * 15, [50, label, { split: true }], right(420, a, { split: true, dy: -1.3 }), right(520, b, { split: true, dy: 1.1 })])
    ]]
  },
  {
    name: "takaisinperintä selittää erotuksen sentilleen",
    outcome: "saved",
    expected: { payDate: "2026-11-13", payPeriodStart: "2026-10-01", payPeriodEnd: "2026-10-31", grossPay: 2900, netPay: 1300, ytdTaxableIncome: 29000 },
    pages: [[
      [800, [50, "Palkkalaskelma", { size: 13 }]],
      [780, [50, "Maksupäivä"], [150, "13.11.2026"]],
      [767, [50, "Palkkakausi"], [150, "1.10.2026 - 31.10.2026"]],
      [720, right(420, "Kausi"), right(520, "Vuoden alusta")],
      ...table(700, [420, 520], [
        ["Bruttopalkka", "2 900,00", "29 000,00"], ["Ennakonpidätys", "-638,00", "-6 380,00"], ["Eläkemaksu", "-211,70", "-2 117,00"],
        ["Oikaisu edelliseltä kaudelta", "-750,30", null], ["Maksetaan", "1 300,00", "20 503,00"]
      ])
    ]]
  },
  {
    name: "takaisinperintä, luvut eivät täsmää nettoon",
    outcome: "review",
    expected: { payDate: "2026-11-13", payPeriodStart: "2026-10-01", payPeriodEnd: "2026-10-31", grossPay: 2900, netPay: 1300, ytdTaxableIncome: 29000 },
    pages: [[
      [800, [50, "Palkkalaskelma", { size: 13 }]],
      [780, [50, "Maksupäivä"], [150, "13.11.2026"]],
      [767, [50, "Palkkakausi"], [150, "1.10.2026 - 31.10.2026"]],
      [720, right(420, "Kausi"), right(520, "Vuoden alusta")],
      ...table(700, [420, 520], [
        ["Bruttopalkka", "2 900,00", "29 000,00"], ["Ennakonpidätys", "-638,00", "-6 380,00"], ["Eläkemaksu", "-211,70", "-2 117,00"],
        ["Oikaisu edelliseltä kaudelta", "-750,29", null], ["Maksetaan", "1 300,00", "20 503,00"]
      ])
    ]]
  },
  {
    name: "lasku",
    outcome: "unknown",
    pages: [[
      [800, [50, "LASKU", { size: 13 }]],
      [780, [50, "Laskun päivä"], [150, "1.6.2026"], [330, "Maksupäivä"], [440, "15.6.2026"]],
      ...table(740, [420], [["Konsultointi", "1 000,00"], ["Brutto", "1 255,00"], ["Netto", "1 000,00"], ["Alv 25,5 %", "255,00"], ["Maksetaan", "1 255,00"]])
    ]]
  },
  {
    name: "vuosiyhteenveto ei ole yksittäinen palkka",
    outcome: "notSaved",
    pages: [[
      [800, [50, "PALKKATODISTUS 2025", { size: 13 }]],
      [780, [50, "Ajalta 1.1.2025 - 31.12.2025"], [330, "Päiväys 5.1.2026"]],
      ...table(740, [420], [["Bruttopalkka", "35 000,00"], ["Ennakonpidätys", "7 000,00"], ["Työeläkemaksu", "2 555,00"], ["Työttömyysvakuutusmaksu", "311,50"], ["Nettopalkka", "25 133,50"]])
    ]]
  },
  {
    name: "vuosisarake ennen kautta",
    outcome: "saved",
    expected: april,
    pages: [[...head(), [720, right(420, "Vuoden alusta"), right(520, "Kausi")], ...table(700, [420, 520], [["Bruttopalkka", "15 000,00", "3 000,00"], ["Ennakonpidätys", "2 771,50", "554,30"], ["Työeläkemaksu", "1 095,00", "219,00"], ["Työttömyysvakuutusmaksu", "133,50", "26,70"], ["Maksetaan", "11 000,00", "2 200,00"]])]]
  },
  {
    name: "työnantajan maksut samassa luettelossa",
    outcome: "saved",
    expected: april,
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ...deductions, ["Maksetaan", "2 200,00"], ["Työnantajan eläkemaksu", "525,00"], ["Työnantajan työttömyysvakuutusmaksu", "6,00"], ["Bruttopalkka vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "kaksi saraketta ilman otsikkoa",
    outcome: "review",
    expected: april,
    pages: [[...head(), ...table(700, [420, 520], [["Bruttopalkka", "3 000,00", "15 000,00"], ["Ennakonpidätys", "554,30", "2 771,50"], ["Työeläkemaksu", "219,00", "1 095,00"], ["Maksetaan", "2 200,00", "11 000,00"]])]]
  },
  {
    name: "vuosiluku sarakkeen otsikkona",
    outcome: "saved",
    expected: april,
    pages: [[...head(), [720, right(340, "Kausi"), right(430, "2026"), right(520, "2025")], ...table(700, [340, 430, 520], [["Bruttopalkka", "3 000,00", "15 000,00", "34 000,00"], ["Ennakonpidätys", "554,30", "2 771,50", "6 000,00"], ["Työeläkemaksu", "219,00", "1 095,00", "2 400,00"], ["Työttömyysvakuutusmaksu", "26,70", "133,50", "300,00"], ["Maksetaan", "2 200,00", "11 000,00", "25 300,00"]])]]
  },
  {
    name: "ennakonpidätys nolla",
    // "Kertymä" alone does not tell from which day it counts.
    outcome: "review",
    uncertain: ["ytdTaxableIncome"],
    expected: {...april, grossPay: 1000, netPay: 918.1, ytdTaxableIncome: 4000},
    pages: [[...head(), [720, right(420, "Kausi"), right(520, "Kertymä")], ...table(700, [420, 520], [["Bruttopalkka", "1 000,00", "4 000,00"], ["Ennakonpidätys", "0,00", "0,00"], ["TyEL-maksu", "73,00", "292,00"], ["TVM", "8,90", "35,60"], ["Maksetaan", "918,10", "3 672,40"]])]]
  },
  {
    name: "kaksi laskelmaa samassa tiedostossa",
    outcome: "review",
    expected: april,
    pages: [["15.5.2026", "1.4.2026", "30.4.2026", "15 000,00"], ["15.6.2026", "1.5.2026", "31.5.2026", "18 000,00"]].map(([d, a, b, y])=>[...head(d, a, b), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ...deductions, ["Maksetaan", "2 200,00"], ["Bruttopalkka vuoden alusta", y]])])
  },
  {
    name: "verokortin kertymä ei ole vuoden bruttopalkka",
    outcome: "review",
    expected: april,
    pages: [[...head(), [740, [50, "Verokortin kertymä 12 500,00 Tuloraja 40 000,00"]], ...table(700, [420], [["Bruttopalkka", "3 000,00"], ...deductions, ["Maksetaan", "2 200,00"]])]]
  },
  {
    name: "kumulatiivinen lohko oudolla otsikolla",
    outcome: "review",
    expected: april,
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ...deductions, ["Maksetaan", "2 200,00"]]), [620, [50, "Tammikuu - huhtikuu"]], ...table(600, [420], [["Bruttopalkka", "15 000,00"], ["Ennakonpidätys", "2 771,50"], ["Maksetaan", "11 000,00"]])]]
  },
  {
    name: "tunnit ja hinta samalla rivillä",
    outcome: "saved",
    expected: april,
    pages: [[...head(), [720, right(250, "Tunnit"), right(330, "Hinta"), right(420, "Euroa"), right(520, "Vuoden alusta")], ...table(700, [250, 330, 420, 520], [["Tuntipalkka", "160,00", "18,75", "3 000,00", "15 000,00"], ["Bruttopalkka", "160,00", null, "3 000,00", "15 000,00"], ["Ennakonpidätys", "18,48 %", null, "-554,30", "-2 771,50"], ["Työntekijän eläkemaksu", "7,30 %", null, "-219,00", "-1 095,00"], ["Tt-vakuutusmaksu", "0,89 %", null, "-26,70", "-133,50"], ["Maksetaan", null, null, "2 200,00", "11 000,00"]])]]
  },
  {
    name: "luontoisetu ja lounasvähennys",
    outcome: "saved",
    expected: {...april, grossPay: 3020, netPay: 2120},
    pages: [[...head(), [720, right(420, "Kausi"), right(520, "Vuoden alusta")], ...table(700, [420, 520], [["Kuukausipalkka", "3 000,00", "14 900,00"], ["Puhelinetu", "20,00", "100,00"], ["Veronalainen palkka yhteensä", "3 020,00", "15 000,00"], ...deductions.map(([a, b])=>[a, b, "1,00"]), ["Lounasvähennys", "-80,00", "-80,00"], ["Maksetaan", "2 120,00", "11 000,00"]])]]
  },
  {
    name: "ISO-päivämäärät ja englanti",
    outcome: "saved",
    expected: april,
    pages: [[[800, [50, "Salary slip"]], [780, [50, "Payment date: 2026-05-15"]], [767, [50, "Pay period: 2026-04-01 - 2026-04-30"]], [720, right(420, "Current"), right(520, "YTD")], ...table(700, [420, 520], [["Gross salary", "3 000,00", "15 000,00"], ["Withholding tax", "554,30", "2 771,50"], ["Employee pension contribution", "219,00", "1 095,00"], ["Unemployment insurance", "26,70", "133,50"], ["Net salary", "2 200,00", "11 000,00"]])]]
  },
  {
    name: "negatiivinen oikaisulaskelma",
    outcome: "review",
    expected: {...april, grossPay: -300, netPay: -220},
    pages: [[...head(), [720, right(420, "Kausi"), right(520, "Vuoden alusta")], ...table(700, [420, 520], [["Bruttopalkka", "-300,00", "15 000,00"], ["Ennakonpidätys", "55,43", "2 771,50"], ["Työeläkemaksu", "21,90", "1 095,00"], ["Työttömyysvakuutusmaksu", "2,67", "133,50"], ["Maksetaan", "-220,00", "11 000,00"]])]]
  },
  {
    name: "kaksi kautta, sama maksupäivä ja samat summat",
    outcome: "review",
    expected: { grossPay: 3000, netPay: 2200, ytdTaxableIncome: 15000 },
    pages: [["1.3.2026", "31.3.2026"], ["1.4.2026", "30.4.2026"]].map(([a, b]) => [...head("15.5.2026", a, b), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ...deductions, ["Maksetaan", "2 200,00"], ["Bruttopalkka vuoden alusta", "15 000,00"]])])
  },
  {
    name: "vuosisarake ensin, sivuarvot oikeasta sarakkeesta",
    outcome: "saved",
    expected: {...april, grossPay: 3020, cashPay: 3000, withholdingPeriod: -600, withholdingYtd: -3000, previousYearTaxableIncome: 34000},
    pages: [[...head(), [720, right(340, "Edellinen vuosi"), right(430, "Vuoden alusta"), right(520, "Kausi")], ...table(700, [340, 430, 520], [["Rahapalkka", "33 900,00", "14 900,00", "3 000,00"], ["Puhelinetu", "100,00", "100,00", "20,00"], ["Ennakonpid. al. tulo", "34 000,00", "15 000,00", "3 020,00"], ["Ennakonpidätys", "-6 800,00", "-3 000,00", "-600,00"], ["Työeläkemaksu", "-2 400,00", "-1 095,00", "-200,00"], ["Maksetaan", "24 700,00", "10 805,00", "2 200,00"]])]]
  },
  {
    name: "rahapalkka ja luontoisetu ilman bruttosummaa",
    outcome: "review",
    expected: { payDate: "2026-05-15", netPay: 2200, ytdTaxableIncome: 15000 },
    uncertain: ["grossPay"],
    pages: [[...head(), ...table(700, [420], [["Rahapalkka", "3 000,00"], ["Puhelinetu", "20,00"], ["Ennakonpidätys", "-600,00"], ["Työeläkemaksu", "-200,00"], ["Maksetaan", "2 200,00"], ["Veronalainen tulo vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "luontoisetu puuttuu bruttosummasta",
    outcome: "review",
    expected: { payDate: "2026-05-15", netPay: 2200, ytdTaxableIncome: 15000 },
    uncertain: ["grossPay"],
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ["Puhelinetu", "20,00"], ["Ennakonpidätys", "-600,00"], ["Työeläkemaksu", "-200,00"], ["Maksetaan", "2 200,00"], ["Bruttopalkka vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "jäsenmaksu peritään nettopalkasta eikä maksettavaa näytetä",
    outcome: "review",
    expected: { payDate: "2026-05-15", grossPay: 3000, ytdTaxableIncome: 15000 },
    uncertain: ["netPay"],
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ...deductions, ["Nettopalkka", "2 200,00"], ["Ay-jäsenmaksu", "-40,00"], ["Bruttopalkka vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "ennakonpidätys kahdella rivillä",
    outcome: "saved",
    expected: {...april, withholdingPeriod: -600},
    missing: ["withholdingYtd"],
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ["Ennakonpidätys", "-500,00"], ["Ennakonpidätys", "-100,00"], ["Työeläkemaksu", "-200,00"], ["Maksetaan", "2 200,00"], ["Bruttopalkka vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "ennakonpidätys kahdella rivillä ennestään tutulla sanastolla",
    outcome: "saved",
    expected: {...april, withholdingPeriod: -600},
    missing: ["withholdingYtd"],
    pages: [[...head(), ...table(700, [420], [["Veronalainen palkka", "3 000,00"], ["Ennakonpidätys", "-500,00"], ["Ennakonpidätys", "-100,00"], ["Työeläkemaksu", "-200,00"], ["Maksetaan", "2 200,00"], ["Veronalainen vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "toinen eläkemaksu ei sovi maksettavaan",
    outcome: "review",
    expected: april,
    pages: [[...head(), ...table(700, [420, 520], [["Bruttopalkka", "3 000,00"], ["Ennakonpidätys", "-600,00"], ["Työeläkemaksu", "-200,00"], ["Työeläkemaksu", "-100,00"], ["Maksetaan", "2 200,00"], ["Bruttopalkka vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "jäsenmaksurivin luvut jäävät epäselviksi",
    outcome: "review",
    expected: april,
    pages: [[...head(), ...table(700, [420, 520], [["Bruttopalkka", "3 000,00"], ["Ennakonpidätys", "-600,00"], ["Työeläkemaksu", "-200,00"], ["Ay-jäsenmaksu", "-40,00", "-75,00"], ["Maksetaan", "2 200,00"], ["Bruttopalkka vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "ennakonpidätys kahdella samansuuruisella rivillä",
    outcome: "saved",
    expected: {...april, withholdingPeriod: -600},
    missing: ["withholdingYtd"],
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ["Ennakonpidätys", "-300,00"], ["Ennakonpidätys", "-300,00"], ["Työeläkemaksu", "-200,00"], ["Vähennykset yhteensä", "800,00"], ["Maksetaan", "2 200,00"], ["Veronalainen vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "samansuuruiset pidätysrivit ennestään tutulla sanastolla",
    outcome: "saved",
    expected: {...april, withholdingPeriod: -600},
    missing: ["withholdingYtd"],
    pages: [[...head(), ...table(700, [420], [["Veronalainen palkka", "3 000,00"], ["Ennakonpidätys", "-300,00"], ["Ennakonpidätys", "-300,00"], ["Työeläkemaksu", "-200,00"], ["Vähennykset yhteensä", "800,00"], ["Maksetaan", "2 200,00"], ["Veronalainen vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "sama pidätys toistuu yhteenvedossa",
    outcome: "saved",
    expected: {...april, withholdingPeriod: -600},
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ["Ennakonpidätys", "-600,00"], ["Työeläkemaksu", "-200,00"], ["Vähennykset yhteensä", "800,00"], ["Ennakonpidätys yhteensä", "600,00"], ["Maksetaan", "2 200,00"], ["Veronalainen vuoden alusta", "15 000,00"]])]]
  },
  {
    name: "vähennysten yhteissumma ei vastaa erittelyä",
    outcome: "review",
    expected: april,
    pages: [[...head(), ...table(700, [420], [["Bruttopalkka", "3 000,00"], ["Ennakonpidätys", "-700,00"], ["Työeläkemaksu", "-200,00"], ["Vähennykset yhteensä", "800,00"], ["Maksetaan", "2 200,00"], ["Veronalainen vuoden alusta", "15 000,00"]])]]
  },
  { name: "skannattu kuva ilman tekstiä", outcome: "noText", pages: [[]] }
];
