import { paymentState, projectPayroll } from "../model.js";

// Figures for the Seuranta home view. Only confirmed, realized payments count.
// Money is summed in whole cents. A missing amount gives null, never a guess.
const DAY = 86400000;
const toCents = value => typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) : null;
const epoch = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const iso = time => new Date(time).toISOString().slice(0, 10);
const byDate = (a, b) => a.values.payDate.localeCompare(b.values.payDate);

function total(rows, key) {
  let sum = 0;
  for (const row of rows) {
    const value = toCents(row.values[key]);
    if (value === null) return null;
    sum += value;
  }
  return rows.length ? sum : null;
}

/** The local calendar day as YYYY-MM-DD. */
export function localIso(date = new Date()) {
  const pad = number => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Estimated next payday from one source's own rhythm, or null. It needs four
 * paydays in a steady one-week, two-week or monthly rhythm; anything irregular,
 * or a payday that should already have been imported, gives no estimate.
 */
export function nextPayday(rows, today) {
  const sources = new Map();
  for (const row of rows) {
    const id = row.incomeSourceId || "";
    if (!sources.has(id)) sources.set(id, new Set());
    sources.get(id).add(row.values.payDate);
  }
  let best = null;
  for (const [incomeSourceId, set] of sources) {
    const dates = [...set].sort().slice(-5);
    if (dates.length < 4) continue;
    const gaps = dates.slice(1).map((date, index) => (epoch(date) - epoch(dates[index])) / DAY);
    const last = dates.at(-1);
    let date = null, rhythm;
    for (const days of [7, 14]) {
      if (gaps.every(gap => Math.abs(gap - days) <= 2)) {
        date = iso(epoch(last) + days * DAY);
        rhythm = days === 7 ? "week" : "two-weeks";
      }
    }
    if (!date && gaps.every(gap => gap >= 26 && gap <= 35)) {
      // A weekend moves single paydays, so use the most typical day of month.
      const days = dates.map(value => +value.slice(8)).sort((a, b) => a - b);
      const day = days[Math.floor(days.length / 2)];
      const year = +last.slice(0, 4), month = +last.slice(5, 7);
      const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      date = iso(Date.UTC(year, month, Math.min(day, length)));
      rhythm = "month";
    }
    if (!date || date < today) continue;
    if (!best || date < best.date) best = {
      date, rhythm, incomeSourceId: incomeSourceId || null, daysLeft: (epoch(date) - epoch(today)) / DAY
    };
  }
  return best;
}

function yearFigures(rows, year) {
  const months = Array.from({length: 12}, (_, index) => {
    const prefix = `${year}-${String(index + 1).padStart(2, "0")}`;
    const paid = rows.filter(row => row.values.payDate.startsWith(prefix));
    return {month: index + 1, payments: paid.length, net: total(paid, "netPay"), gross: total(paid, "grossPay")};
  });
  const own = rows.filter(row => row.values.payDate.startsWith(year + "-"));
  return {payments: own.length, net: total(own, "netPay"), gross: total(own, "grossPay"), months};
}

/** Everything the home view shows for the selected year. */
export function homeView(records, year, now = new Date()) {
  const today = localIso(now);
  const projection = projectPayroll(records);
  const paid = projection.active
    .filter(row => row.values?.payDate && paymentState(row, now) === "realized").sort(byDate);

  let latest = null;
  const lastDate = paid.at(-1)?.values.payDate;
  if (lastDate) {
    const rows = paid.filter(row => row.values.payDate === lastDate);
    const net = total(rows, "netPay"), gross = total(rows, "grossPay");
    latest = {
      date: lastDate, payments: rows.length, net, gross,
      incomeSourceId: rows.length === 1 ? rows[0].incomeSourceId || null : null,
      kept: net !== null && gross > 0 ? net / gross : null, change: null
    };
    if (rows.length === 1 && rows[0].incomeSourceId) {
      // Compare with the same employer's previous payday only.
      const same = paid.filter(row => row.incomeSourceId === rows[0].incomeSourceId && row.values.payDate < lastDate);
      const previousDate = same.at(-1)?.values.payDate;
      const previous = previousDate ? total(same.filter(row => row.values.payDate === previousDate), "netPay") : null;
      if (previous !== null && net !== null && epoch(lastDate) - epoch(previousDate) <= 45 * DAY)
        latest.change = net - previous;
    }
  }

  const figures = yearFigures(paid, year);
  const unresolved = projection.unresolved
    .filter(row => !row.values?.payDate || row.values.payDate.startsWith(year + "-")).length;
  const paidMonths = figures.months.filter(month => month.payments > 0);
  const known = paidMonths.length > 0 && paidMonths.every(month => month.net !== null);
  const best = known ? paidMonths.reduce((top, month) => month.net > top.net ? month : top) : null;

  // Same period a year earlier. Only when both years have payments in exactly
  // the same months, so a half-imported year never looks like a pay rise.
  let versusLastYear = null;
  const cutoff = String(year) === today.slice(0, 4) ? today.slice(5) : "12-31";
  const before = paid.filter(row => row.values.payDate.startsWith(year - 1 + "-") && row.values.payDate.slice(5) <= cutoff);
  const beforeMonths = yearFigures(before, year - 1);
  const sameMonths = figures.months.every((month, index) =>
    (month.payments > 0) === (beforeMonths.months[index].payments > 0));
  const beforeUnresolved = projection.unresolved.some(row => row.values?.payDate?.startsWith(year - 1 + "-"));
  if (!unresolved && !beforeUnresolved && sameMonths && figures.net !== null && beforeMonths.net > 0)
    versusLastYear = {difference: figures.net - beforeMonths.net, partial: cutoff !== "12-31"};

  return {
    today, year, latest, unresolved, versusLastYear, best,
    next: projection.unresolved.length ? null : nextPayday(paid, today),
    ...figures,
    kept: figures.net !== null && figures.gross > 0 ? figures.net / figures.gross : null,
    monthlyAverage: known ? Math.round(figures.net / paidMonths.length) : null
  };
}
