import { migrateLegacyRecord } from "../model.js";
import { localIso } from "./home-model.mjs";

const DAY = 86400000;
export const DEMO_SOURCE = Object.freeze({id: "esimerkki", name: "Esimerkkityö"});

/**
 * Invented two-week payslips from the start of last year up to today. Nothing
 * here comes from a real payslip, and the percentages are not a tax reference.
 */
export function demoRecords(now = new Date()) {
  const today = localIso(now);
  const end = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8));
  // The latest Friday, today included.
  const last = end - ((new Date(end).getUTCDay() + 2) % 7) * DAY;
  const first = Date.UTC(+today.slice(0, 4) - 1, 0, 1);
  const dates = [];
  for (let time = last; time >= first; time -= 14 * DAY) dates.unshift(time);
  const iso = time => new Date(time).toISOString().slice(0, 10);
  const taxRate = 19.5, additionalRate = 41, taxLimit = 48000, otherRate = 8.2;
  let year = null, accumulated = 0, withheld = 0, holidayPaid = false;
  return dates.map((time, index) => {
    const payDate = iso(time);
    if (payDate.slice(0, 4) !== year) {
      year = payDate.slice(0, 4);
      accumulated = withheld = 0;
      holidayPaid = false;
    }
    const hourlyRate = year === today.slice(0, 4) ? 18.9 : 18.35;
    const overtimeHours = [0, 4, 0, 8, 0, 0, 6, 12, 0][index % 9];
    const holiday = !holidayPaid && payDate.slice(5, 7) === "06" ? 1480 : 0;
    if (holiday) holidayPaid = true;
    const cents = Math.round((hourlyRate * 80 + overtimeHours * hourlyRate * 1.5 + holiday) * 100);
    const room = Math.max(0, Math.round(taxLimit * 100) - accumulated);
    const basic = Math.min(cents, room);
    const tax = Math.round(basic * taxRate / 100 + (cents - basic) * additionalRate / 100);
    const other = Math.round(cents * otherRate / 100);
    accumulated += cents;
    withheld += tax;
    return migrateLegacyRecord({
      id: "demo-" + payDate, recordSchemaVersion: 3, incomeSourceId: DEMO_SOURCE.id,
      values: {
        payDate, payPeriodStart: iso(time - 20 * DAY), payPeriodEnd: iso(time - 7 * DAY),
        grossPay: cents / 100, netPay: (cents - tax - other) / 100,
        withholdingPeriod: tax / 100, withholdingYtd: withheld / 100, ytdTaxableIncome: accumulated / 100,
        taxCardAccumulatedIncome: accumulated / 100, taxLimit, taxRate, additionalRate,
        overtimeHours, kta: hourlyRate
      },
      payLines: [
        {label: "Palkkiotyö", quantity: 80, amount: Math.round(hourlyRate * 8000) / 100},
        ...(overtimeHours ? [{label: "Ylityö 50 %", quantity: overtimeHours, amount: (cents - Math.round(hourlyRate * 8000) - holiday * 100) / 100}] : []),
        ...(holiday ? [{label: "Lomaraha", amount: holiday}] : []),
        ...["Työeläkemaksu", "Työttömyysvakuutusmaksu", "Ammattiliiton jäsenmaksu"].map(label => ({label, amount: -Math.floor(other / 4) / 100})),
        {label: "Sairausvakuutusmaksu", amount: -(other - 3 * Math.floor(other / 4)) / 100}
      ]
    });
  });
}
