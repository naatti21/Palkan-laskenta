import { BASE_PREMIUM, rowCategory, rowCheck, rowNameKey, rowsOf } from "./pay-rows.js";

// Basic earnings of a payslip: ordinary work without overtime, supplements and
// bonuses. Everything is concluded from the rows of the payslips and from what the
// user has told. No employer's names or pay codes are known here.
const number = value => typeof value === "number" && Number.isFinite(value) ? value : null;
const round = value => Math.round(value * 100) / 100 || 0;
const sum = (items, pick = item => item) => round(items.reduce((total, item) => total + pick(item), 0));
const median = values => { const list = [...values].sort((a, b) => a - b); return list[Math.floor(list.length / 2)]; };
const near = (a, b, limit = 0.05) => Math.abs(a - b) < limit;

const WORK = new Set(["base", "piecework"]);
const OVERTIME = { overtime_50: 0.5, overtime_50_weekly: 0.5, overtime_100: 1, overtime_100_daily: 1, overtime_100_weekly: 1 };
const PART = {
  public_holiday: "publicHoliday", sick_pay: "sickPay", worktime_bank_use: "bank", worktime_bank_add: "bank", worktime_reduction: "bank", worktime_flex: "bank",
  sunday: "supplements", weekly_rest: "supplements", shift: "supplements", evening: "supplements", night: "supplements", saturday: "supplements", on_call: "supplements",
  holiday_pay: "holidayPay", holiday_compensation: "holidayPay", holiday_bonus: "holidayBonus", benefit: "benefit", overtime_base: "overtime"
};
const OUTSIDE = new Set(["withholding", "pension", "unemployment_insurance", "union_fee", "sickness_fund", "other_deduction", "expense_allowance"]);

const isMonthly = line => rowCategory(line) === "base" && (/kuukausi|\bkk\b|månad|monthly/i.test(String(line.label ?? "")) || number(line.quantity) == null);
const workRows = record => rowsOf(record).filter(line => WORK.has(rowCategory(line)) && number(line.amount) != null);
const timedRows = record => workRows(record).filter(line => !isMonthly(line) && line.quantity > 0);
const openPremium = line => ["incentive", "unknown"].includes(rowCategory(line)) && number(line.amount) != null;

/** Is the row paid for the same hours as the work: one work row or all of them? */
function sameHours(record, line) {
  const hours = timedRows(record).map(row => row.quantity);
  return number(line.quantity) > 0 && number(line.unitPrice) != null && hours.length > 0 && [...hours, sum(hours)].some(value => near(value, line.quantity));
}

/**
 * Does each premium belong to the basic pay? Records of one income source, oldest
 * first. Returns name → { label, role, why, payslips }. `role`: "base", "bonus" or
 * "ask". `why`: "user", "hours" (paid for the same hours as the work), "steady"
 * (about the same amount on nearly every payslip), "rare" or "unclear".
 */
export function premiumRoles(records, names = {}) {
  const found = new Map();
  records.forEach((record, index) => {
    for (const line of rowsOf(record)) {
      if (!openPremium(line) && rowCategory(line) !== BASE_PREMIUM) continue;
      const key = rowNameKey(line.label);
      const item = found.get(key) ?? { key, label: line.label, category: rowCategory(line), first: index, payslips: new Set(), amounts: [], hours: 0 };
      found.set(key, item);
      item.payslips.add(index);
      item.amounts.push(line.amount);
      if (sameHours(record, line)) item.hours++;
    }
  });
  const roles = new Map();
  for (const { key, label, category, first, payslips, amounts, hours } of found.values()) {
    const typical = median(amounts), share = payslips.size / (records.length - first);
    const steady = typical > 0 && payslips.size >= 4 && share >= 0.8 && amounts.filter(amount => near(amount, typical, typical * 0.05 + 0.005)).length >= amounts.length * 0.75;
    const [role, why] = category === BASE_PREMIUM ? ["base", "user"] : names[key] === "incentive" ? ["bonus", "user"] :
      hours > amounts.length / 2 ? ["base", "hours"] :
      // A strange name says nothing by itself, so it is never guessed to be a bonus.
      category === "unknown" ? ["ask", "unclear"] : steady ? ["base", "steady"] :
      payslips.size === 1 || share <= 0.35 ? ["bonus", "rare"] : ["ask", "unclear"];
    roles.set(key, { key, label, category, role, why, payslips: payslips.size });
  }
  return roles;
}

/**
 * How many overtime hours have their basic pay on the work rows? An overtime row
 * can hold the whole pay (50 % → 1.5 × the hourly pay) or only the increase
 * (0.5 ×). In the latter case the basic pay of the same hours is on another row.
 * Null when the rows do not tell.
 */
function overtimeInWork(record, rate) {
  const rows = rowsOf(record).filter(line => rowCategory(line) in OVERTIME && line.amount);
  if (!rows.length || rowsOf(record).some(line => rowCategory(line) === "overtime_base")) return 0;
  const hourly = number(record.values?.kta) > 0 ? record.values.kta : rate;
  let hours = 0;
  for (const line of rows) {
    if (!(line.quantity > 0)) return null;
    if (line.amount / line.quantity / hourly < OVERTIME[rowCategory(line)] + 0.5) hours += line.quantity;
  }
  return round(hours);
}

/**
 * Splits the gross pay of a payslip. `regular` is null when it cannot be counted,
 * and `problem` tells why: "rows" (the rows do not give the gross pay), "work" (no
 * row of basic pay) or "hours" (overtime cannot be told from ordinary hours).
 */
export function splitPay(record, roles) {
  const parts = { work: 0, premium: 0, publicHoliday: 0, sickPay: 0, bank: 0, overtime: 0, overtimeBase: 0, supplements: 0, bonus: 0, holidayPay: 0, holidayBonus: 0, benefit: 0, open: 0 };
  const result = { record, parts, regular: null, rate: null, monthly: null, workHours: null, overtimeHours: null, problem: null };
  if (rowCheck(record).gross !== 0) return { ...result, problem: "rows" };
  let hourPremium = 0;
  for (const line of rowsOf(record)) {
    const category = rowCategory(line), amount = number(line.amount);
    if (OUTSIDE.has(category) || amount == null) continue;
    const role = roles.get(rowNameKey(line.label))?.role;
    const part = WORK.has(category) ? "work" : category in OVERTIME ? "overtime" : PART[category] ??
      (role === "base" ? "premium" : role === "bonus" ? "bonus" : "open");
    parts[part] += amount;
    if (part === "premium" && sameHours(record, line)) hourPremium += amount;
  }
  const work = workRows(record), timed = timedRows(record), monthly = work.filter(isMonthly);
  if (timed.length) {
    result.workHours = sum(timed, line => line.quantity);
    const hourly = (sum(timed, line => line.amount) + hourPremium) / result.workHours;
    const hours = monthly.length ? 0 : overtimeInWork(record, hourly);
    result.rate = round(hourly);
    if (hours == null || hours > result.workHours) result.problem = "hours";
    else {
      result.overtimeHours = hours;
      parts.overtimeBase = round(hours * hourly);
    }
  }
  if (monthly.length) result.monthly = sum(monthly, line => line.amount);
  for (const key of Object.keys(parts)) parts[key] = round(parts[key]);
  const other = parts.holidayPay || parts.sickPay || parts.publicHoliday;
  if (!work.length && !other) result.problem = "work";
  if (!result.problem) result.regular = round(parts.work + parts.premium - parts.overtimeBase + parts.publicHoliday + parts.sickPay + parts.bank);
  return result;
}

const DAY = 86400000;
const time = iso => Date.parse(iso + "T00:00:00Z");
/** Working days (Mon–Fri) of each month in a period. */
function workdays(start, end) {
  const months = new Map();
  for (let day = time(start); day <= time(end); day += DAY) {
    const date = new Date(day);
    if (date.getUTCDay() % 6 === 0) continue;
    const month = date.toISOString().slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + 1);
  }
  return months;
}
const monthDays = month => workdays(month + "-01", new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10)).get(month);

/**
 * Basic earnings by the month of the work. A pay period over the end of a month is
 * shared by its working days, which is an estimate. A month is `complete` only when
 * every working day belongs to a payslip that could be counted.
 */
export function basePayMonths(splits, year) {
  const months = Array.from({ length: 12 }, (_, index) => ({ month: `${year}-${String(index + 1).padStart(2, "0")}`, regular: 0, holidayPay: 0, days: 0 }));
  for (const { record, regular, parts } of splits) {
    const { payPeriodStart: start, payPeriodEnd: end } = record.values ?? {};
    if (regular == null || !start || !end || end < start || time(end) - time(start) > 45 * DAY) continue;
    const shares = workdays(start, end), all = [...shares.values()].reduce((a, b) => a + b, 0);
    for (const item of months) {
      const days = shares.get(item.month);
      if (!days) continue;
      item.regular += regular * days / all;
      item.holidayPay += parts.holidayPay * days / all;
      item.days += days;
    }
  }
  return months.map(item => ({ ...item, regular: round(item.regular), holidayPay: round(item.holidayPay), workdays: monthDays(item.month), complete: item.days === monthDays(item.month) }));
}

/**
 * Pay that no saved payslip tells about: the printed total of the year grows more
 * than the pay of the payslip. One income source, one year, oldest first. `amount`
 * below zero means that the total and the payslips disagree.
 */
export function payGaps(records) {
  const gaps = [];
  let total = 0, after = null;
  for (const { values } of records) {
    const ytd = number(values?.ytdTaxableIncome), gross = number(values?.grossPay);
    if (ytd == null || gross == null) { if (gross != null && total != null) total = round(total + gross); after = values?.payDate ?? after; continue; }
    const amount = round(ytd - gross - total);
    if (Math.abs(amount) > 0.01) gaps.push({ after, before: values.payDate, amount });
    total = ytd;
    after = values.payDate;
  }
  return gaps;
}

/** Everything about the basic pay of one year for the newest income source. */
export function basePayReport(records, year, names = {}) {
  const dated = records.filter(record => record.values?.payDate).sort((a, b) => a.values.payDate.localeCompare(b.values.payDate));
  const inYear = dated.filter(record => record.values.payDate.startsWith(year + "-"));
  const source = inYear.at(-1)?.incomeSourceId ?? null;
  const own = dated.filter(record => (record.incomeSourceId ?? null) === source);
  const roles = premiumRoles(own, names);
  const splits = own.map(record => splitPay(record, roles));
  const chosen = splits.filter(({ record }) => inYear.includes(record));
  return { year, source, otherSources: inYear.some(record => (record.incomeSourceId ?? null) !== source), roles: [...roles.values()],
    splits: chosen, months: basePayMonths(splits, year), gaps: payGaps(chosen.map(({ record }) => record)) };
}
