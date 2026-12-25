// Proves the amounts of a payslip from the amounts printed on it. It does not
// read text: payslip-layout.js gives it rows with a kind and an amount. Every
// printed amount of the pay period has to fit, also the rows whose name the app
// does not know. One amount without an explanation means: ask the user.

// Only for floating point noise: a difference of one cent must not pass.
export const TOLERANCE = 0.005;
export const same = (a, b) => Math.abs(a - b) <= TOLERANCE;
export const sum = values => values.reduce((total, value) => total + value, 0);
export const unique = values => [...new Map(values.map(value => [value.toFixed(2), value])).values()];

const DEDUCTIONS = ["withholding", "pension", "unemployment", "union", "other"];
const MAX_READINGS = 20000;

// The same amount twice is two separate rows or one row repeated in a summary,
// and one of the rows can be the sum of the others.
function rowSets(values) {
  const sets = [values];
  const once = unique(values);
  if (once.length < values.length) sets.push(once);
  // A row that is printed again in the summary can be the whole amount.
  if (once.length > 1) for (const value of once) if (values.filter(other => same(other, value)).length > 1) sets.push([value]);
  for (const list of [values, once]) if (list.length > 2) list.forEach((total, index) => {
    const rest = list.filter((value, i) => i !== index);
    if (same(sum(rest), total)) sets.push(rest);
  });
  return sets;
}

// "Ay-jäsenmaksu" in the list is "Ay-jäsenmaksut" in the summary.
const sameName = label => String(label ?? "").replace(/maksut$/, "maksu");

// Meals and a loan can cost the same, so for these kinds an equal amount is a
// repeat only under the same name, and a sum only when the row is called one.
function namedSets(rows) {
  const sets = [rows];
  const once = [...new Map(rows.map(row => [`${sameName(row.label)}|${Math.abs(row.value).toFixed(2)}`, row])).values()];
  if (once.length < rows.length) sets.push(once);
  for (const list of [rows, once]) {
    const parts = list.filter(row => !row.total);
    if (parts.length && parts.length < list.length && list.filter(row => row.total).every(row => same(Math.abs(sum(parts.map(part => part.value))), Math.abs(row.value)))) sets.push(parts);
  }
  return sets.map(set => set.map(row => row.value));
}
// A second page can list the days and tickets behind an allowance. Its rows and
// their sum stand together there; the sum is then compared with the first page.
function withoutItemisation(rows) {
  const main = rows.find(row => ["gross", "taxable"].includes(row.kind))?.page;
  const left = [];
  let block = [];
  for (const row of rows) {
    const apart = row.kind === "unknown" && row.page != null && row.page !== main;
    if (apart && !row.total) { block.push(row); continue; }
    if (!(apart && block.length && same(sum(block.map(item => item.value)), row.value))) left.push(...block);
    block = [];
    left.push(row);
  }
  return [...left, ...block];
}
const STATUTORY = ["withholding", "pension", "unemployment"];
const PAYMENT_RE = /tili|pankki|maks|netto|bank|konto|account|net\b|\bpay/;

// A deduction is printed as 12,00 or as -12,00. When one kind has both signs,
// the rarer one is money given back.
function asDeductions(values) {
  const plus = values.filter(value => value > 0).length;
  const minus = values.filter(value => value < 0).length;
  if (!plus || !minus) return [values.map(Math.abs)];
  // -600,00 in the list and 600,00 in the summary are the same amount.
  const [first] = values;
  if (values.every(value => same(Math.abs(value), Math.abs(first)))) return [[Math.abs(first)], [0]];
  return plus === minus ? [values, values.map(value => -value)] : [plus > minus ? values : values.map(value => -value)];
}

// The pay rows above the deductions that add up to the pay, or null. A row can be
// plain information ("Säännöllinen työaika 80,00"), and a row that looks like
// information can be pay ("Arkipyhäkorvaus KTA"). Only a few such mix-ups are
// tried, so that a wrong amount does not fit by chance.
const MAX_MIXED_UP = 3;
export function payAmong(rows, amounts) {
  const fits = set => amounts.some(amount => same(sum([...set].map(row => row.value)), amount));
  const search = (set, from, left) => {
    if (fits(set)) return set;
    if (!left) return null;
    for (let index = from; index < rows.length; index++) {
      const next = new Set(set);
      if (!next.delete(rows[index])) next.add(rows[index]);
      const found = search(next, index + 1, left - 1);
      if (found) return found;
    }
    return null;
  };
  const named = rows.filter(row => row.kind === "unknown");
  for (let mixedUp = 0; mixedUp <= MAX_MIXED_UP; mixedUp++) {
    const found = search(new Set(named), 0, mixedUp) ?? search(new Set(rows), 0, mixedUp);
    if (found?.size) return found;
  }
  return null;
}

// The smallest set of rows that explains exactly `gap` more euros of deductions, or
// null. All of the rows are printed with a minus, or all without one.
const MAX_EXPLAINING = 4;
const MAX_CANDIDATES = 16;
function rowsExplaining(rows, gap) {
  if (same(gap, 0) || rows.length > MAX_CANDIDATES) return null;
  const search = (chosen, total, from, left, target) => {
    if (!left) return same(total, target) ? chosen : null;
    for (let index = from; index <= rows.length - left; index++) {
      const found = search([...chosen, rows[index]], total + rows[index].value, index + 1, left - 1, target);
      if (found) return found;
    }
    return null;
  };
  for (let size = 1; size <= Math.min(MAX_EXPLAINING, rows.length); size++) {
    const found = search([], 0, 0, size, -gap) ?? search([], 0, 0, size, gap);
    if (found) return found;
  }
  return null;
}

function combinations(options) {
  return options.reduce((all, list) => all.flatMap(head => list.map(item => [...head, item])), [[]]);
}

// rows: [{ kind, value, label, total, page }] in printing order, the pay period only. Kinds:
// the names in DEDUCTIONS, "benefit", "allowance", the totals "taxable", "gross",
// "cash", "deductions", "benefits", "allowances", "unknown", and "info" for a
// row that is left out unless the pay needs it. Returns
// { withholding } or { reason } that tells why nothing was proven. When only the
// meaning of some rows is open, `openRows` has them. `accepted` has the names of
// rows that the user has already seen on a payslip of this structure and saved.
// When the sums do not fit, `calculation` tells what was counted: { gross, benefits,
// allowances, deductions: [{ kind, amount }], paid, gap, left }. `gap` is how much more
// than the known deductions was taken from the pay, `left` the rows not counted.
export function proveAmounts(allRows, gross, paid, accepted = new Set()) {
  const rows = allRows.filter(row => row.kind !== "info");
  const of = kind => rows.filter(row => row.kind === kind).map(row => row.value);
  const totals = kind => unique(of(kind).map(Math.abs));
  const printed = { cash: unique(of("cash")), benefits: totals("benefits"), allowances: totals("allowances"), deductions: totals("deductions") };
  if (!(gross > 0) || paid < 0) return { reason: "Kauden bruttopalkka ei ole positiivinen tai maksettava on miinuksella" };
  if (printed.cash.length > 1 || printed.benefits.length > 1 || printed.allowances.length > 1) return { reason: "Laskelmassa on useita eri välisummia" };
  // "Bruttopalkka" next to "Veronalainen palkka" is the same amount or the money part.
  const otherGross = [...of("gross"), ...of("taxable")].filter(value => !same(value, gross));

  const unknown = withoutItemisation(rows).filter(row => row.kind === "unknown" && !same(row.value, 0));
  const kinds = DEDUCTIONS.map(kind => (STATUTORY.includes(kind) ? rowSets(of(kind).filter(value => !same(value, 0))) : namedSets(rows.filter(row => row.kind === kind && !same(row.value, 0)))).flatMap(asDeductions));
  // A single withholding row can also be a refund, when only its sign says so.
  if (kinds[0].every(set => set.length === 1)) kinds[0].push(...kinds[0].map(set => [-set[0]]));
  const detail = (kind, total) => namedSets(rows.filter(row => row.kind === kind)).map(sum).filter(value => !total.length || !of(kind).length || same(Math.abs(value), total[0]))
    .map(value => total.length ? total[0] : value);
  const options = [detail("benefit", printed.benefits), detail("allowance", printed.allowances), ...kinds];
  if (options.reduce((count, list) => count * list.length, 1) * (unknown.length + 1) > MAX_READINGS) return { reason: "Laskelmassa on liikaa toistuvia rivejä" };

  // "Ennakonpidätyksen alainen tulo" names the taxable pay itself. When it, the
  // statutory deductions and the paid amount fit to the cent, and pay rows above the
  // deductions add up to it, the other rows there are information.
  const taxable = rows.some(row => row.kind === "taxable" && same(row.value, gross)) && of("withholding").length && of("pension").length;
  const above = allRows.slice(0, Math.max(0, allRows.findIndex(row => DEDUCTIONS.includes(row.kind))))
    .filter(row => ["unknown", "info"].includes(row.kind) && !row.total && !same(row.value, 0));
  const payAbove = taxable ? payAmong(above, unique([gross, gross - (printed.benefits[0] ?? 0)])) : null;
  const explained = new Set(payAbove ? above : []);

  // Rows that are neither known deductions nor part of the pay. One of them can be a
  // deduction although its name looks like information ("Sairausvakuutusmaksu").
  const firstDeduction = allRows.findIndex(row => DEDUCTIONS.includes(row.kind));
  const candidates = allRows.filter((row, index) => ["unknown", "info"].includes(row.kind) && !row.total && !same(row.value, 0) && !payAbove?.has(row) &&
    (payAbove || firstDeduction >= 0 && index > firstDeduction) && ![gross, paid].some(value => same(Math.abs(row.value), value)));

  const proofs = [];
  let calculation = null;
  let explaining = null;
  let sumsMatch = false;
  let openRows = null;
  for (const [benefits, allowances, ...sets] of combinations(options)) {
    const cash = gross - benefits;
    if (printed.cash.length && !same(printed.cash[0], cash)) continue;
    if (otherGross.some(value => !same(value, cash))) continue;
    const [tax, pension, unemployment, union, other] = sets.map(sum);
    const known = tax + pension + unemployment + union + other;
    const needed = cash + allowances - paid;
    const gap = Math.round((needed - known) * 100) / 100;
    if (!calculation || Math.abs(gap) < Math.abs(calculation.gap)) {
      calculation = { gross, benefits, allowances, paid, gap, left: candidates, deductions: DEDUCTIONS.map((kind, index) => ({ kind, amount: sum(sets[index]) })).filter(item => !same(item.amount, 0)) };
    }
    if (printed.deductions.every(value => [needed, needed - tax, tax + pension + unemployment].some(group => same(Math.abs(group), value)))) {
      const found = rowsExplaining(candidates, gap);
      if (found && (!explaining || found.length < explaining.rows.length)) explaining = { rows: found, tax };
    }

    // Unknown rows are pay up to some row and deductions or additions after it.
    for (let split = 0; split <= unknown.length; split++) {
      const pay = unknown.slice(0, split).filter(row => !row.total);
      const rest = unknown.slice(split);
      const paySum = sum(pay.map(row => row.value));
      const payMatches = same(paySum, cash) || same(paySum, gross);
      for (const later of [rest.filter(row => !row.total), []]) for (const sign of later.length ? [-1, 1] : [1]) {
        // The pay itself printed again is never a deduction from it.
        if (later.some(row => same(Math.abs(row.value), cash) || same(Math.abs(row.value), gross))) continue;
        const extra = later.map(row => sign * row.value);
        const all = known + sum(extra);
        const optional = union + other + sum(extra);
        const statutory = pension + unemployment;
        const groups = [all, all - tax, tax, statutory, optional, tax + statutory, all - allowances].map(Math.abs);
        const listed = same(all, needed) && printed.deductions.every(value => groups.some(group => same(group, value)));
        // Only a total is printed for the deductions, beside the tax.
        const [total] = printed.deductions;
        const totalOnly = !statutory && !later.length && sets[0].length === 1 && tax > 0 && printed.deductions.length === 1 &&
          (same(total, needed) && total >= known - TOLERANCE || same(total + tax, needed) && total >= known - tax - TOLERANCE);
        if (!listed && !totalOnly) continue;
        sumsMatch = true;
        // Now everything else has to be a repeat or a subtotal of these.
        const subtotals = [...groups, gross, cash, paid, needed, paid - allowances, benefits, allowances, ...(payMatches ? [paySum] : []), ...(total == null ? [] : [total]), ...sets.flat(), cash - tax];
        const used = new Set([...(payMatches ? pay : []), ...(listed ? later : [])]);
        // An equal amount alone proves nothing: a loan payment can be as large as
        // the pension. The row has to be a sum by its name, or the pay itself.
        const repeats = row => row.total ? [...subtotals, ...[...used].map(other => other.value)].some(value => same(Math.abs(row.value), Math.abs(value))) :
          row.value > 0 && (same(row.value, gross) || same(row.value, cash) || same(row.value, paid) && PAYMENT_RE.test(row.label ?? ""));
        const open = unknown.filter(row => !used.has(row) && !repeats(row) && !(listed && explained.has(row)) && !accepted.has(row.label));
        if (open.length) {
          if (!openRows || open.length < openRows.length) openRows = open;
          continue;
        }
        proofs.push(tax);
      }
    }
  }
  // A few rows fit the difference to the cent. That can be chance, so the user is
  // asked once, about every row whose meaning this decides.
  if (!proofs.length && !sumsMatch && explaining) {
    const open = candidates.filter(row => (row.kind === "unknown" || explaining.rows.includes(row)) && !accepted.has(row.label));
    if (open.length) return { reason: "Laskelmassa on rivi, jonka merkitystä en tunnista", openRows: open };
    proofs.push(explaining.tax);
  }
  if (!proofs.length) {
    return sumsMatch ? { reason: "Laskelmassa on rivi, jonka merkitystä en tunnista", openRows } : { reason: "Brutto, vähennykset ja maksettava summa eivät täsmää sentilleen", calculation };
  }
  if (!proofs.every(tax => same(tax, proofs[0]))) return { reason: "Ennakonpidätyksen voi lukea kahdella tavalla" };
  return { withholding: of("withholding").length ? proofs[0] : null };
}
