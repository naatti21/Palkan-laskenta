import { PARSER_VERSION, payLineCategory } from "./parser.js";

// Reads the saved pay rows again. The rows keep more than the fixed fields of a
// payslip, and a row saved earlier gets the name that the app knows today.
const number = value => typeof value === "number" && Number.isFinite(value) ? value : null;
const round = value => Math.round(value * 100) / 100 || 0;
const total = values => round(values.reduce((sum, value) => sum + value, 0));

export const rowsOf = record => Array.isArray(record?.payLines) ? record.payLines : [];

const BASE_PAY = /kuukausipalk|tuntipalk|aikapalk|peruspalk/i;
export function rowCategory(line) {
  const category = payLineCategory(line?.label, line?.code ?? "");
  if (category !== "unknown") return category;
  if (BASE_PAY.test(line?.label ?? "")) return "base";
  return line?.category || "unknown";
}

// 0.5.0 threw away the rows whose hours and price did not give the amount. Only
// the same PDF can bring them back.
export const mayMissRows = record => record?.kind !== "forecast" && record?.parser?.version === "0.5.0" && PARSER_VERSION !== "0.5.0";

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
  ["base", "Peruspalkka ja palkkiotyö", ["base", "piecework"], true],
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
