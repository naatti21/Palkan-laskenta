import { payLineCategory } from "./parser.js";

// Reads the saved pay rows again. The rows keep more than the fixed fields of a
// payslip, and a row saved earlier gets the name that the app knows today.
const number = value => typeof value === "number" && Number.isFinite(value) ? value : null;
const round = value => Math.round(value * 100) / 100 || 0;
const total = values => round(values.reduce((sum, value) => sum + value, 0));

// A premium that the user has told to be a part of the basic pay.
export const BASE_PREMIUM = "base_premium";
export const rowsOf = record => Array.isArray(record?.payLines) ? record.payLines : [];

export function rowCategory(line) {
  if (line?.category === BASE_PREMIUM) return BASE_PREMIUM;
  const category = payLineCategory(line?.label);
  return category === "unknown" ? line?.category || "unknown" : category;
}

// What the user has told about rows that the app does not know: name → category.
export const ROW_NAMES_KEY = "payRowNames:v1";
export const rowNameKey = label => String(label ?? "").toLocaleLowerCase("fi-FI").replace(/\s+/g, " ").trim().slice(0, 160);
export const NAMEABLE = [
  ["base", "Peruspalkka"], [BASE_PREMIUM, "Peruspalkkaan kuuluva palkkio"], ["overtime_50", "Ylityö 50 %"], ["overtime_100", "Ylityö 100 %"], ["sunday", "Sunnuntaityö"], ["weekly_rest", "Viikkolepo tai viikkovapaa"],
  ["shift", "Vuoro-, ilta- tai yölisä"], ["holiday_bonus", "Lomaraha"], ["holiday_pay", "Lomapalkka"], ["holiday_compensation", "Lomakorvaus"],
  ["public_holiday", "Arkipyhäkorvaus"], ["sick_pay", "Sairausajan palkka"], ["incentive", "Palkkio tai bonus"], ["on_call", "Varallaolo tai päivystys"],
  ["worktime_bank_use", "Työaikapankista käytetty"], ["worktime_bank_add", "Työaikapankkiin siirretty"], ["worktime_reduction", "Työajan lyhennys"],
  ["benefit", "Luontoisetu"], ["expense_allowance", "Matka- tai päiväraha"], ["other_deduction", "Muu vähennys"]
];
const nameable = new Set(NAMEABLE.map(([category]) => category));
/** Keeps only valid names, for example from a backup. */
export function safeRowNames(names) {
  if (!names || typeof names !== "object" || Array.isArray(names)) return {};
  return Object.fromEntries(Object.entries(names).map(([name, category]) => [rowNameKey(name), category])
    .filter(([name, category]) => name && name !== "__proto__" && nameable.has(category)).slice(0, 1000));
}

const HOLIDAY = new Set(["holiday_bonus", "holiday_pay", "holiday_compensation"]);
/**
 * Readers 0.6.0 and 0.6.1 saved "Lomarahat 1 200,00" of the summary beside the row
 * "Lomaraha", so the holiday bonus counted twice. The repeat stands below the
 * deductions, has no pay code, and the rows above already give the gross pay.
 */
function withoutRepeats(record) {
  const rows = rowsOf(record), gross = number(record?.values?.grossPay);
  const first = rows.findIndex(line => OUTSIDE_GROSS.has(rowCategory(line)));
  const repeats = first < 0 || gross == null ? [] : rows.slice(first).filter(line => !line.code && line.amount > 0 && HOLIDAY.has(rowCategory(line)));
  if (!repeats.length) return record;
  const above = rows.slice(0, first);
  if (![above, above.filter(line => rowCategory(line) !== "benefit")].some(lines => sumOf(lines) === round(gross))) return record;
  const { netGap } = record.parser ?? {};
  return { ...record, payLines: rows.filter(line => !repeats.includes(line)),
    ...(number(netGap) == null ? {} : { parser: { ...record.parser, netGap: round(netGap + sumOf(repeats)) } }) };
}

/**
 * Gives a kind to the rows whose name the app does not know. First what the user
 * has told. Then the pay code, but only as this employer uses it: the same code
 * stands on another row of the same income source, and every known name there
 * means the same kind. Saved records are not changed.
 */
export function nameRows(saved, names = {}) {
  const records = saved.map(withoutRepeats);
  const known = line => {
    const category = payLineCategory(line.label), told = names[rowNameKey(line.label)];
    // Only the user knows whether a premium belongs to the basic pay.
    if (category === "incentive" && told === BASE_PREMIUM) return told;
    return category === "unknown" ? told ?? null : category;
  };
  const codes = new Map();
  const codeOf = (record, line) => line.code ? (record.incomeSourceId ?? "") + "|" + line.code : null;
  for (const record of records) for (const line of rowsOf(record)) {
    const code = codeOf(record, line), category = code && known(line);
    if (category) codes.set(code, (codes.get(code) ?? new Set()).add(category));
  }
  return records.map(record => {
    let changed = false;
    const payLines = rowsOf(record).map(line => {
      const same = codes.get(codeOf(record, line));
      const category = known(line) ?? (same?.size === 1 ? [...same][0] : null);
      if (!category || category === line.category) return line;
      changed = true;
      return { ...line, category };
    });
    return changed ? { ...record, payLines } : record;
  });
}

/** Rows that only the user can name, and the ones already named. */
export function openRowNames(records, names = {}) {
  const found = new Map();
  for (const record of records) for (const line of rowsOf(record)) {
    const key = rowNameKey(line.label);
    if (!key || payLineCategory(line.label) !== "unknown" || !(names[key] || rowCategory(line) === "unknown")) continue;
    const row = found.get(key) ?? { key, label: line.label, category: names[key] ?? "", amounts: [], payslips: new Set() };
    found.set(key, row);
    row.payslips.add(record);
    if (number(line.amount) != null) row.amounts.push(line.amount);
  }
  return [...found.values()].map(({ amounts, payslips, ...row }) => ({ ...row, payslips: payslips.size, amount: amounts.length ? total(amounts) : null }));
}

const OUTSIDE_GROSS = new Set(["withholding", "pension", "unemployment_insurance", "union_fee", "sickness_fund", "other_deduction", "expense_allowance"]);
const sumOf = lines => total(lines.map(line => line.amount));
/**
 * Do the saved rows explain the pay? `gross` is the part of the gross pay that the
 * pay rows leave open and `net` the same for the paid amount with every row: 0 when
 * they agree to the cent, null when it is not known. The reader knows both from the
 * paper. An older payslip is counted from its rows.
 */
export function rowCheck(record) {
  const { rowGap, netGap } = record?.parser ?? {};
  if (number(rowGap) != null || number(netGap) != null) return { gross: number(rowGap), net: number(netGap) };
  const rows = rowsOf(record), gross = number(record?.values?.grossPay), paid = number(record?.values?.netPay);
  if (!rows.length || rows.some(line => number(line.amount) == null)) return { gross: null, net: null };
  const cash = rows.filter(line => rowCategory(line) !== "benefit");
  const pay = rows.filter(line => !OUTSIDE_GROSS.has(rowCategory(line)));
  const readings = [pay, pay.filter(line => cash.includes(line)), pay.filter(line => cash.includes(line) && (rowCategory(line) !== "unknown" || line.amount > 0))];
  return { gross: gross != null && readings.some(lines => lines.length && sumOf(lines) === round(gross)) ? 0 : null, net: paid != null && sumOf(cash) === round(paid) ? 0 : null };
}
export const rowsExplainPay = record => { const { gross, net } = rowCheck(record); return gross === 0 && net === 0; };

// 0.5.0 threw away the rows whose hours and price did not give the amount, and
// 0.5.1 still the rows without a pay code. 0.6.0 could take an "INFO" row for the
// pay row of the same amount. Only the same PDF can bring them back.
export function mayMissRows(record) {
  if (!record || record.kind === "forecast") return false;
  return record.parser?.version === "0.5.0" || ["0.5.1", "0.6.0"].includes(record.parser?.version) && !rowsExplainPay(record);
}

/** Bonus rows. A production premium paid for the same hours as the basic pay is ordinary pay. */
export function bonusRows(record) {
  const rows = rowsOf(record);
  const hours = rows.filter(line => ["base", "piecework"].includes(rowCategory(line))).map(line => number(line.quantity)).filter(value => value > 0);
  return rows.filter(line => rowCategory(line) === "incentive" && !hours.some(value => number(line.quantity) != null && Math.abs(value - line.quantity) < 0.05));
}

/**
 * Pension, unemployment, union and sickness payments as a share of the gross pay.
 * Null unless both insurance payments that everyone pays are there and every row
 * is a real deduction.
 */
export function sideDeductionRate(record) {
  const gross = number(record?.values?.grossPay);
  const rows = rowsOf(record).filter(line => ["pension", "unemployment_insurance", "union_fee", "sickness_fund"].includes(rowCategory(line)));
  const has = category => rows.some(line => rowCategory(line) === category);
  if (!(gross > 0) || !has("pension") || !has("unemployment_insurance") || rows.some(line => !(number(line.amount) < 0))) return null;
  const rate = -total(rows.map(line => line.amount)) / gross * 100;
  return rate <= 30 ? round(rate) : null;
}

const BANK = { use: ["worktime_bank_use", "worktimeBankUseHours"], add: ["worktime_bank_add", "worktimeBankAddHours"] };

/**
 * Worktime bank entries of each payslip. Both directions are positive hours.
 * A known payslip prints an addition as a negative row, because the pay moves
 * to the bank. When any addition is negative, a positive one is its reversal.
 */
export function bankMoves(records) {
  const moves = records.map(record => {
    const move = { record, unknown: 0, found: false };
    for (const [side, [category, key]] of Object.entries(BANK)) {
      const rows = rowsOf(record).filter(row => rowCategory(row) === category);
      const hours = rows.map(row => number(row.quantity));
      const saved = number(record.values?.[key]);
      const corrected = Boolean(record.corrections?.[key]);
      const readable = rows.length && !hours.includes(null);
      move[side] = corrected ? saved : readable ? total(hours) : saved;
      if (rows.length && move[side] == null) move.unknown++;
      if (rows.length || saved != null) move.found = true;
      const amounts = rows.map(row => number(row.amount)).filter(value => value != null);
      move[side + "Amount"] = amounts.length ? total(amounts) : null;
    }
    return move;
  });
  const negative = moves.some(move => move.add < 0);
  for (const move of moves) {
    if (negative && move.add != null) move.add = round(-move.add);
    if (negative && move.addAmount != null) move.addAmount = round(-move.addAmount);
  }
  return moves;
}

const GROUPS = [
  ["base", "Peruspalkka ja palkkiotyö", ["base", BASE_PREMIUM, "piecework", "overtime_base"], true],
  ["overtime", "Ylityö", ["overtime_100_daily", "overtime_50_weekly", "overtime_100_weekly", "overtime_50", "overtime_100"], true],
  ["sunday", "Sunnuntaityö", ["sunday"], true],
  ["rest", "Viikkolepo ja viikkovapaa", ["weekly_rest"], true],
  ["shift", "Vuoro-, ilta-, yö- ja lauantailisät", ["shift", "evening", "night", "saturday"], true],
  ["holidayBonus", "Lomaraha", ["holiday_bonus"]],
  ["holidayPay", "Lomapalkka", ["holiday_pay"]],
  ["holidayCompensation", "Lomakorvaus", ["holiday_compensation"]],
  ["publicHoliday", "Arkipyhäkorvaus", ["public_holiday"], true],
  ["sickPay", "Sairausajan palkka", ["sick_pay"], true],
  ["bonus", "Palkkiot ja bonukset", ["incentive"]],
  ["bankUse", "Työaikapankista käytetty", ["worktime_bank_use"], true],
  ["bankAdd", "Työaikapankkiin siirretty", ["worktime_bank_add"], true],
  ["reduction", "Työajan lyhennys ja jousto", ["worktime_reduction", "worktime_flex"], true],
  ["onCall", "Varallaolo ja päivystys", ["on_call"], true],
  ["benefit", "Luontoisedut", ["benefit"]],
  ["expenses", "Matka- ja päivärahat", ["expense_allowance"]],
  ["other", "Muut rivit", ["unknown"]],
  ["withholding", "Ennakonpidätys", ["withholding"]],
  ["pension", "Eläkemaksu", ["pension"]],
  ["unemployment", "Työttömyysvakuutusmaksu", ["unemployment_insurance"]],
  ["union", "Ammattiliiton jäsenmaksu", ["union_fee"]],
  ["sickness", "Sairausvakuutus ja sairauskassa", ["sickness_fund"]],
  ["otherDeduction", "Ulosotto ja palkkaennakko", ["other_deduction"]]
];
const GROUP_OF = new Map(GROUPS.flatMap(([id, , categories]) => categories.map(category => [category, id])));

/** Every saved pay row by its kind. `hours` only where the rows tell time. */
export function payRowGroups(records) {
  const groups = new Map(GROUPS.map(([id, label, , timed]) => [id, { id, label, timed: Boolean(timed), amounts: [], hours: [], missing: 0, payslips: new Set(), rows: new Map() }]));
  for (const record of records) for (const line of rowsOf(record)) {
    const group = groups.get(GROUP_OF.get(rowCategory(line)) ?? "other");
    const amount = number(line.amount), quantity = number(line.quantity);
    // A quantity without a price can be a copy of the amount or a percentage base.
    const hours = group.timed && quantity != null && (line.unitPrice != null || line.unitType === "h") ? quantity : null;
    group.payslips.add(record);
    const name = [line.code, line.label].filter(Boolean).join(" · ") || "Nimetön rivi";
    const row = group.rows.get(name) ?? { name, amounts: [], hours: [], payslips: new Set() };
    group.rows.set(name, row);
    row.payslips.add(record);
    for (const target of [group, row]) {
      if (amount != null) target.amounts.push(amount);
      if (hours != null) target.hours.push(hours);
    }
    if (amount == null) group.missing++;
  }
  const done = item => ({ ...item, payslips: item.payslips.size,
    amount: item.amounts.length ? total(item.amounts) : null, hours: item.hours.length ? total(item.hours) : null });
  return [...groups.values()].filter(group => group.payslips.size).map(({ rows, ...group }) => {
    const { amounts, ...rest } = done(group);
    return { ...rest, rows: [...rows.values()].map(done).map(({ amounts: _, ...row }) => row) };
  });
}
