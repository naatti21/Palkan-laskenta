// The oracle of the PDF corpus. It calculates every invented payslip in whole
// cents, before anything is printed. It never imports the reader it tests.
const pct = (cents, basisPoints) => Math.round(cents * basisPoints / 10000);
const sum = rows => rows.reduce((total, row) => total + row.amount, 0);

// pay: [labelKey, amount] or [labelKey, quantity ×100, unit price]
// Amounts are cents. `after` is deducted from and `extra` added to the net pay.
export function calculate(scenario) {
  const pay = scenario.pay.map(([key, a, b]) => b == null ? { key, amount: a } : { key, qty: a, price: b, amount: Math.round(a * b / 100) });
  const benefits = (scenario.benefits ?? []).map(([key, amount]) => ({ key, amount }));
  const cash = sum(pay);
  const taxable = cash + sum(benefits);
  const taxes = scenario.taxes?.map(([key, amount]) => ({ key, amount })) ?? [{ key: "tax", amount: pct(taxable, scenario.taxRate ?? 2150) }];
  const pension = pct(taxable, 730);
  const unemployment = pct(taxable, 89);
  const after = (scenario.after ?? []).map(([key, amount]) => ({ key, amount }));
  const extra = (scenario.extra ?? []).map(([key, amount]) => ({ key, amount }));
  const tax = sum(taxes);
  const net = cash - tax - pension - unemployment;
  const paid = net - sum(after) + sum(extra);
  const earlier = scenario.earlier ?? { cash: 1234517, benefits: 8000 * (benefits.length ? 1 : 0), tax: 265421, paid: 868193 };
  const year = {
    cash: earlier.cash + cash, taxable: earlier.cash + earlier.benefits + taxable, tax: earlier.tax + tax,
    pension: pct(earlier.cash + earlier.benefits, 730) + pension, unemployment: pct(earlier.cash + earlier.benefits, 89) + unemployment,
    paid: earlier.paid + paid
  };
  return { pay, benefits, taxes, after, extra, cash, taxable, tax, pension, unemployment, net, paid, year, previous: 3512345,
    payDate: scenario.payDate ?? "2026-05-15", start: scenario.start ?? "2026-04-01", end: scenario.end ?? "2026-04-30" };
}

const euros = cents => cents == null ? null : cents / 100;

// What a correct import contains. null = the payslip does not print it.
export function truthOf(slip, hidden = []) {
  const shown = (key, value) => hidden.includes(key) ? null : value;
  return {
    payDate: shown("payDate", slip.payDate),
    payPeriodStart: shown("period", slip.start), payPeriodEnd: shown("period", slip.end),
    grossPay: euros(slip.taxable), netPay: euros(slip.paid),
    ytdTaxableIncome: shown("year", euros(slip.year.taxable)),
    cashPay: euros(slip.cash), withholdingPeriod: euros(-slip.tax) || 0,
    withholdingYtd: shown("year", euros(-slip.year.tax)),
    previousYearTaxableIncome: euros(slip.previous)
  };
}

// The kind each printed row belongs to. Rows whose name nobody can know are "unknown".
const KINDS = { month: "base", hours: "base", ot50: "overtime", ot100: "overtime", evening: "shift", sunday: "sunday", holidayPay: "holidayPay", holidayBonus: "holidayBonus",
  bonus: "bonus", correction: "other", odd: "other", phone: "benefit", car: "benefit", daily: "expenses", km: "expenses", union: "union", distraint: "otherDeduction", parking: "other",
  tax: "withholding", taxRefund: "withholding", taxExtra: "withholding", pension: "pension", unemployment: "unemployment" };

// Every row that a correct import saves. Deductions are negative.
export function rowsOf(slip) {
  const row = (key, amount, item = {}) => ({ key, kind: KINDS[key], amount: euros(amount), quantity: euros(item.qty) });
  return [...slip.pay.map(item => row(item.key, item.amount, item)), ...slip.benefits.map(item => row(item.key, item.amount)),
    ...slip.taxes.map(item => row(item.key, -item.amount)), row("pension", -slip.pension), row("unemployment", -slip.unemployment),
    ...slip.after.map(item => row(item.key, -item.amount)), ...slip.extra.map(item => row(item.key, item.amount))].filter(item => item.amount);
}

const hour = (h, price) => [h * 100, price];
export const scenarios = {
  kuukausipalkka: { pay: [["month", 312000]] },
  "tuntipalkka ja ylityöt": { pay: [["hours", ...hour(151.5, 1874)], ["ot50", ...hour(6.25, 2811)], ["ot100", ...hour(3, 3748)], ["evening", ...hour(22, 141)], ["sunday", ...hour(7.5, 1874)]] },
  "lomapalkka ja lomaraha": { pay: [["month", 187250], ["holidayPay", 121333], ["holidayBonus", 60667]], payDate: "2026-07-31", start: "2026-07-01", end: "2026-07-31" },
  tulospalkkio: { pay: [["month", 298000], ["bonus", 154321]], taxRate: 2875 },
  "puhelin- ja autoetu": { pay: [["month", 402500]], benefits: [["phone", 2000], ["car", 61500]] },
  "päiväraha ja kilometrit": { pay: [["month", 276040]], extra: [["daily", 10800], ["km", 7315]] },
  "etu ja päiväraha yhdessä": { pay: [["month", 345678]], benefits: [["phone", 2000]], extra: [["daily", 5400]], after: [["union", 4149]] },
  "jäsenmaksu ja ulosotto": { pay: [["month", 289900]], after: [["union", 3479], ["distraint", 31250]] },
  "tuntematon vähennys": { pay: [["month", 289900]], after: [["parking", 4550]] },
  "tuntematon palkkalaji": { pay: [["month", 254000], ["odd", 13377]] },
  "takautuva palkankorjaus": { pay: [["month", 310000], ["correction", -28745]] },
  "ennakonpidätyksen palautus": { pay: [["month", 310000]], taxes: [["tax", 66650], ["taxRefund", -4210]] },
  "lisäpidätys omalla rivillä": { pay: [["month", 310000]], taxes: [["tax", 66650], ["taxExtra", 5000]] },
  "kaksi samansuuruista pidätystä": { pay: [["month", 310000]], taxes: [["tax", 33325], ["tax", 33325]] },
  "vero nolla": { pay: [["hours", ...hour(41, 1290)]], taxRate: 0, earlier: { cash: 105780, benefits: 0, tax: 0, paid: 97117 } },
  "maksettava nolla": { pay: [["month", 120000]], taxRate: 1000, after: [["distraint", 98172]] },
  "joulukuun palkka tammikuussa": { pay: [["month", 331000]], payDate: "2026-01-08", start: "2025-12-01", end: "2025-12-31", earlier: { cash: 0, benefits: 0, tax: 0, paid: 0 } },
  "palkkakausi vuodenvaihteen yli": { pay: [["month", 158000]], payDate: "2026-01-09", start: "2025-12-22", end: "2026-01-04", earlier: { cash: 0, benefits: 0, tax: 0, paid: 0 } },
  "vuoden viimeinen palkka": { pay: [["month", 331000]], payDate: "2026-12-31", start: "2026-12-01", end: "2026-12-31", earlier: { cash: 3641000, benefits: 0, tax: 782815, paid: 2560017 } },
  "kaksi viikkoa": { pay: [["hours", ...hour(80, 2015)], ["evening", ...hour(16.5, 137)]], payDate: "2026-09-25", start: "2026-09-07", end: "2026-09-20" }
};
