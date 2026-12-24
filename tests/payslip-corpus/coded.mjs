import { makeTextPdf } from "../staging/pdf-helper.mjs";

// The "Palkkalaskelma/palkkatodistus" structure with coded rows, one text row at
// a time. The structure is from tests/fixtures; every amount is invented.
const cents = value => Math.round(value * 100);
const money = value => {
  const [whole, part] = (Math.abs(value) / 100).toFixed(2).split(".");
  return `${value < 0 ? "-" : ""}${whole.replace(/\B(?=(\d{3})+$)/g, " ")},${part}`;
};

// pay: [name, amount]; after: rows below the deductions, [name, amount, counted].
// hidden: cents taken from the pay without any row that tells it.
export function codedSlip({ pay = [], after = [], error = 0, hidden = 0, month = 4, year = 27000 } = {}) {
  const rows = [["13001 Palkkiotyö 80,00 20,00", 1600], ["20110 Sunnuntaityö 10,00 25,00", 250], ["20512 Työaikapankin lisäys -5,00 20,00", -100], ...pay];
  const gross = rows.reduce((total, [, amount, counted = true]) => total + (counted ? cents(amount) : 0), 0);
  const tax = -Math.round(gross * 0.3), pension = -Math.round(gross * 0.0715), unemployment = -Math.round(gross * 0.0089);
  const net = gross + tax + pension + unemployment - 3000 - hidden + after.reduce((total, [, amount, counted = true]) => total + (counted ? cents(amount) : 0), 0);
  const line = ([name, amount]) => `${name} ${money(cents(amount))}`;
  const lines = ["PALKKALASKELMA/PALKKATODISTUS", "Perustiedot", `Palkkakausi 1.${month}.2026 - 14.${month}.2026`, `Maksupäivä 24.${month}.2026`, `Maksetaan ${money(net + error)}`,
    "KTA 25,07", "PP 19,44", "Prosentti1 32,5% Tuloraja 40 000,00€", "Prosentti2 47,0%", "ERITTELYT YKSIKÖT/MÄÄRÄ A-HINTA YHTEENSÄ",
    ...rows.map(line), `90000 Ennakonpidätys 12 028,58 ${money(tax)}`, `90010 Työeläkemaksu ${money(pension)}`, `90020 Työttömyysvakuutusmaksu ${money(unemployment)}`, "84000 Ammattiliiton jäsenmaksu -30,00", ...after.map(line),
    "KERTYMÄ PALKKAKAUDELTA", `Ennakonpid. al. tul ${money(gross)}`, `Ennakonpidätys ${money(tax)}`, `Maksetaan ${money(net + error)}`,
    "KERTYMÄ VUODEN ALUSTA", `Ennakonpid. al. tul ${money(cents(year))}`, "Ennakonpidätys -8 000,00"];
  return { pdf: () => makeTextPdf(lines), truth: { payDate: `2026-0${month}-24`, payPeriodStart: `2026-0${month}-01`, payPeriodEnd: `2026-0${month}-14`,
    grossPay: gross / 100, netPay: (net + error) / 100, ytdTaxableIncome: year, withholdingPeriod: tax / 100, withholdingYtd: -8000 } };
}

const coded = (name, options, more = {}) => ({ id: `koodirivit, yksi palsta / ${name}`, origin: "oma", group: "koodirivit", html: null, ...codedSlip(options), ...more });
export const strangeRow = ["90100 Talkoopotti", 12, false];
export const infoDeduction = ["90030 Sairausvakuutusmaksu", -29.42];

export const codedCases = [
  coded("perusrivit", {}),
  coded("korvaus keskituntiansion mukaan", { pay: [["30010 Arkipyhäkorvaus KTA 8,00 25,07", 200.56]] }),
  coded("sairausajan palkka", { pay: [["30011 Sairausajan palkka keskituntiansio 8,00 25,07", 200.56]] }),
  coded("vuosiloma", { pay: [["30210 Vuosiloma lomapäivät 5,00 100,00", 500], ["30200 Lomaraha", 250]] }),
  coded("tuntirivi ilman rahaa", { pay: [["30300 Säännöllinen työaika", 80, false]] }),
  coded("tuntematon vähennys", { after: [["90100 Henkilöstökerho", -10]] }),
  coded("vieras rivi vähennysten jälkeen", { after: [strangeRow] }, { mustAsk: true }),
  coded("vähennys, joka näyttää tiedolta", { after: [infoDeduction] }, { mustAsk: true }),
  coded("vähennys ja tietorivi", { after: [["90100 Henkilöstökerho", -10], ["99010 Lomatunnit", 35.5, false]] }, { mustAsk: true }),
  coded("vähennys ilman riviä", { hidden: 4321 }, { mustAsk: true }),
  coded("maksettava sentin väärin", { pay: [["30010 Arkipyhäkorvaus KTA 8,00 25,07", 200.56]], error: 1 }, { mustAsk: true, truth: null })
];
