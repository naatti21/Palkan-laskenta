import { daysBetween, readLayout } from "./payslip-layout.js";
import { validate } from "./parser.js";
import { same, sum } from "./payslip-proof.js";

// The last check before a payslip may be saved without asking. It is the same
// for every reader: the line-based parser, the column reader and the fields the
// user has taught. A value passes only when it stands on the paper with a clear
// meaning and the amounts add up to the cent.
const OPEN = 0.85;
const CORE = ["payDate", "payPeriodStart", "payPeriodEnd", "grossPay", "netPay", "ytdTaxableIncome"];
const TAUGHT = "Paikallinen vahvistettu kenttäkartta";
const equal = (a, b) => a != null && b != null && (typeof a === "number" ? same(a, b) : a === b);

// The table of the old payslips prints a whole row of names and then a whole row
// of amounts: Ver.al.ans, Rahapalkka, Enn.pid, Väh.yht., (Korvaukset,) Maksetaan.
function legacyProof(parsed, text) {
  const lines = text.split("\n");
  const row = lines[lines.findIndex(line => /Kauden tiedot.*Ver\.al\.ans.*Maksetaan/i.test(line)) + 1] ?? "";
  const amounts = [...row.matchAll(/-?(?:\d{1,3}(?: \d{3})+|\d+),\d{2}(?!\d)/g)].map(match => Number(match[0].replace(/ /g, "").replace(",", ".")));
  const { grossPay, netPay } = parsed.fields;
  const [gross, cash, tax, deductions, ...rest] = amounts;
  const paid = rest.at(-1);
  if (amounts.length < 5 || amounts.length > 6 || !equal(gross, grossPay.value) || !equal(paid, netPay.value) || cash > gross) return { reason: "Kauden yhteenvedon rivi on epäselvä" };
  if (!same(cash + tax + deductions + sum(rest.slice(0, -1)), paid)) return { reason: "Brutto, vähennykset ja maksettava summa eivät täsmää sentilleen" };
  const of = (...categories) => sum(parsed.payLines.filter(line => categories.includes(line.category)).map(line => line.amount));
  const listed = of("pension", "unemployment_insurance", "union_fee", "sickness_fund");
  if (!same(of("withholding"), tax) || !same(listed, deductions)) return { reason: "Vähennysten erittely ei täsmää yhteenvetoon" };
  return { withholding: -tax };
}

// The names of the rows that keep this payslip from being proven.
export function strangeRows(parsed, layout) {
  if (layout.scanned || parsed.sourceProfile?.startsWith("legacy-table")) return [];
  const known = { gross: parsed.fields.grossPay?.value ?? null, net: parsed.fields.netPay?.value ?? null };
  return readLayout(layout, known).openRows.map(row => row.label);
}

// The values that are read from the rows of each kind.
const OVERTIME = ["overtimeHours", "overtimeCompensation"];
const ROW_FIELDS = {
  overtime_100_daily: ["overtime100DailyHours", ...OVERTIME], overtime_50_weekly: ["overtime50WeeklyHours", ...OVERTIME],
  overtime_100_weekly: ["overtime100WeeklyHours", ...OVERTIME], overtime_50: OVERTIME, overtime_100: OVERTIME,
  sunday: ["sundayHours"], weekly_rest: ["weeklyRestHours"],
  worktime_bank_use: ["worktimeBankUseHours"], worktime_bank_add: ["worktimeBankAddHours"]
};

function printedAmounts(text) {
  return new Set([...text.matchAll(/(?<![\d,])(?:\d{1,3}(?: \d{3})+|\d+)(?:,\d+)?/g)].map(match => Number(match[0].replace(/ /g, "").replace(",", ".")).toFixed(2)));
}

// A pay row is right only when hours × price is the amount of the row. The price
// can be the basic one, so half, one and a half or double of it fits as well.
function rowAddsUp({ quantity, unitPrice, amount }) {
  if (quantity == null || unitPrice == null || amount == null) return true;
  const rounding = 0.006 * (Math.abs(quantity) + Math.abs(unitPrice)) + 0.011;
  // "Lomaraha 50,00 2 400,00 1 200,00" is a percentage of an amount.
  if (Math.abs(Math.abs(quantity * unitPrice) / 100 - Math.abs(amount)) <= rounding / 100 + 0.011) return true;
  return [1, 0.5, 1.5, 2, 2.5, 3].some(times => Math.abs(Math.abs(quantity * unitPrice * times) - Math.abs(amount)) <= rounding * times);
}

// Changes `parsed`: open values get a lower confidence, so that the review shows
// them, and a side value that cannot be proven is left out. Adds
// parsed.verification = { ok, open, reason, openRows } and parsed.evidence. When
// openRows is not empty, the sums fit and only the names of those rows are strange.
// `readingConfirmed`: the user has saved a payslip of this structure as it was read,
// although the sums did not fit. Then clearly named amounts need no new question.
// `rememberReading` tells that saving this one unchanged teaches the same.
export function verifyPayslip(parsed, layout, acceptedRows = new Set(), readingConfirmed = false) {
  const { fields } = parsed;
  const value = key => fields[key]?.value ?? null;
  const taught = key => fields[key]?.source === TAUGHT;
  const legacy = parsed.sourceProfile?.startsWith("legacy-table");
  const found = readLayout(layout, { gross: value("grossPay"), net: value("netPay"), rows: acceptedRows });
  const proof = legacy ? legacyProof(parsed, layout.text) : { reason: found.reason, withholding: found.fields.withholdingPeriod?.value == null ? null : -found.fields.withholdingPeriod.value };
  const proven = !proof.reason && !layout.scanned;
  const clearlyNamed = !legacy && !layout.scanned && !proven && found.clearlyNamed && !found.openRows.length;
  const trusted = readingConfirmed && clearlyNamed;

  const period = value("payPeriodStart") != null && value("payPeriodEnd") != null && daysBetween(value("payPeriodStart"), value("payPeriodEnd"));
  const periodFits = period !== false && period >= 0 && period <= 45;
  const payDateFits = periodFits && value("payDate") >= value("payPeriodStart") && daysBetween(value("payPeriodEnd"), value("payDate")) <= 100;
  const passes = {
    payDate: legacy || taught("payDate") && !found.fields.payDate ? payDateFits : found.payDateVerified && equal(value("payDate"), found.fields.payDate?.value),
    payPeriodStart: legacy ? periodFits : found.periodVerified && equal(value("payPeriodStart"), found.fields.payPeriodStart?.value),
    payPeriodEnd: legacy ? periodFits : found.periodVerified && equal(value("payPeriodEnd"), found.fields.payPeriodEnd?.value),
    grossPay: (proven || trusted) && (legacy || equal(value("grossPay"), found.fields.grossPay?.value)),
    netPay: (proven || trusted) && (legacy || equal(value("netPay"), found.fields.netPay?.value)),
    ytdTaxableIncome: (proven || trusted) && (legacy ? value("ytdTaxableIncome") >= value("grossPay") :
      equal(value("ytdTaxableIncome"), found.fields.ytdTaxableIncome?.value) && found.ytdVerified ||
        trusted && equal(value("ytdTaxableIncome"), found.fields.ytdTaxableIncome?.value) ||
        taught("ytdTaxableIncome") && !found.fields.ytdTaxableIncome?.weak && value("ytdTaxableIncome") > value("grossPay"))
  };
  // Of several amounts the one beside "Maksetaan" is offered first.
  if (fields.netPay?.conflict && fields.netPay.candidates?.includes(found.fields.netPay?.value)) fields.netPay = { ...fields.netPay, value: found.fields.netPay.value };
  const open = CORE.filter(key => value(key) == null || layout.scanned || !passes[key]);
  const openRows = legacy || layout.scanned ? [] : found.openRows.map(({ label, text, page }) => ({ label, text, page }));
  const reason = layout.scanned ? "Teksti on tunnistettu kuvasta, joten numeroissa voi olla virhe" : proof.reason ?? null;
  for (const key of open) {
    const meta = fields[key] ?? { value: null, source: null };
    const amount = ["grossPay", "netPay", "ytdTaxableIncome"].includes(key);
    fields[key] = { ...meta, confidence: meta.value == null ? 0 : Math.min(meta.confidence, OPEN), source: amount && reason && !meta.conflict && !(key === "ytdTaxableIncome" && proven) ? reason : meta.source };
  }

  const ok = !open.length;
  if (trusted) for (const key of ["grossPay", "netPay", "ytdTaxableIncome"]) {
    if (!open.includes(key)) fields[key] = { ...fields[key], confidence: 0.95, source: "Vahvistettu rakenne, summat eivät täsmää rivien kanssa" };
  }
  // The tax of the period is saved too, so an unproven one is shown.
  if (!proven && !(trusted && ok) && value("withholdingPeriod") != null) open.push("withholdingPeriod");

  // Other side values are not shown in the review, so an open one is left out.
  const leaveOut = (key, why) => { if (value(key) != null) fields[key] = { value: null, confidence: 0, source: why }; };
  if (layout.scanned) {
    for (const key of Object.keys(fields)) if (!CORE.includes(key) && key !== "withholdingPeriod") leaveOut(key, reason);
    parsed.payLines = [];
  }
  const printed = printedAmounts(layout.text);
  if (proven && proof.withholding != null) fields.withholdingPeriod = { value: -proof.withholding || 0, confidence: 0.96, source: "Ennakonpidätys kaudelta, summat täsmäävät" };
  else if (proven) leaveOut("withholdingPeriod", "Laskelmassa ei ole ennakonpidätystä");
  // The line-based parser takes the year's tax from the order of the rows, which
  // is right only in the old table. Elsewhere the column has to say it.
  if (!legacy && value("withholdingYtd") != null) {
    const labelled = found.fields.withholdingYtd;
    if (labelled) fields.withholdingYtd = labelled;
    else if (!ok && !equal(Math.abs(value("withholdingYtd")), Math.abs(value("withholdingPeriod") ?? 0))) open.push("withholdingYtd");
    else leaveOut("withholdingYtd", "Laskelma ei kerro vuoden ennakonpidätystä");
  }
  const yearTax = value("withholdingYtd");
  if (yearTax != null && (Math.abs(yearTax) > (value("ytdTaxableIncome") ?? 0) || proof.withholding != null && Math.abs(yearTax) < proof.withholding - 0.005)) {
    leaveOut("withholdingYtd", "Vuoden ennakonpidätys ei sovi vuoden kertymään");
  }
  if (value("cashPay") != null && !(value("cashPay") <= value("grossPay"))) leaveOut("cashPay", "Rahapalkka on bruttopalkkaa suurempi");
  const card = value("taxCardAccumulatedIncome");
  if (card != null && !(card >= value("grossPay") - 0.005 && card <= value("ytdTaxableIncome") * 1.1)) leaveOut("taxCardAccumulatedIncome", "Verokortin kertymä ei sovi muihin summiin");
  // Only the hours of the row itself become uncertain. The row stays with its
  // printed amount, so one odd row never hides the bank, a bonus or holiday pay.
  parsed.payLines = parsed.payLines.map(line => {
    if (rowAddsUp(line)) return line;
    for (const key of ROW_FIELDS[line.category] ?? []) leaveOut(key, "Palkkarivin määrä, hinta ja summa eivät täsmää");
    return { ...line, quantity: null, unitType: null, unitPrice: null };
  });
  const calculated = new Set(["overtimeHours", "overtimeCompensation", "withholdingPeriod"]);
  // A sum of several rows is not printed anywhere.
  for (const [category, keys] of Object.entries(ROW_FIELDS)) {
    if (parsed.payLines.filter(line => line.category === category).length > 1) calculated.add(keys[0]);
  }
  for (const [key, meta] of Object.entries(fields)) {
    if (CORE.includes(key) || calculated.has(key) || typeof meta?.value !== "number") continue;
    if (!printed.has(Math.abs(meta.value).toFixed(2))) leaveOut(key, "Lukua ei löydy laskelmasta");
  }

  parsed.notices = validate(fields);
  parsed.warnings = parsed.notices.map(notice => notice.message);
  parsed.evidence = found.evidence;
  parsed.verification = { ok, open, reason, openRows, calculation: legacy || layout.scanned ? null : found.calculation, trusted: trusted && ok, rememberReading: clearlyNamed };
  return parsed;
}
