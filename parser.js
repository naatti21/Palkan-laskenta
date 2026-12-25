import { normalizePayslipText, readLayout, readPayRows } from "./payslip-layout.js";

// Thousands are grouped in threes. A looser pattern would read the columns
// "160 18,50" as one amount, 16 018,50.
const MONEY_RE = String.raw`-?(?:\d{1,3}(?:[ \u00A0]\d{3})+|\d+),\d{2}(?!\d)`;
const DECIMAL_RE = String.raw`-?\d+(?:[\s\u00A0]\d{3})*(?:,\d+)?`;

export function fiNumber(value) {
  if (value == null || value === "") return null;
  const cleaned = String(value)
    .replace(/\u00A0/g, " ")
    .replace(/[€%]/g, "")
    .replace(/\s+/g, "")
    .replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function isoDate(fiDate) {
  if (!fiDate) return null;
  const m = String(fiDate).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (!m) return null;

  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;

  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

function cleanText(text) {
  return String(text || "")
    .replace(/\r/g, "\n")
    .replace(/[\t]+/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function textLines(text) {
  return text.split("\n").map(line => line.trim()).filter(Boolean);
}

function matchOne(text, regexes, transform = x => x) {
  for (const regex of regexes) {
    const m = text.match(regex);
    if (m) return transform(m[1], m);
  }
  return null;
}

function allNumbersAfterLabel(text, labelRegex) {
  const values = [];
  const regex = new RegExp(`${labelRegex.source}\\s+(${MONEY_RE})`, "gi");
  for (const m of text.matchAll(regex)) values.push(fiNumber(m[1]));
  return values.filter(v => v != null);
}

function numbersInLine(line) {
  return [...String(line || "").matchAll(new RegExp(DECIMAL_RE, "g"))]
    .map(m => fiNumber(m[0]))
    .filter(v => v != null);
}

function lineAfter(lines, predicate) {
  const index = lines.findIndex(predicate);
  return index >= 0 ? (lines[index + 1] || "") : "";
}

function namedUnits(text, labelPattern) {
  return matchOne(text, [
    new RegExp(`(?:^|\\n)[ \\t]*(?:\\d{4,6}\\s+)?${labelPattern}\\s+(${DECIMAL_RE})`, "i")
  ], fiNumber);
}

function codeLastMoney(text, code, labelPattern) {
  const line = matchOne(text, [
    new RegExp(`(${code}\\s+${labelPattern}[^\\n]*)`, "i")
  ]);
  if (!line) return null;
  const nums = [...line.matchAll(new RegExp(MONEY_RE, "g"))].map(m => fiNumber(m[0])).filter(v => v != null);
  return nums.length ? nums.at(-1) : null;
}

function uniqueMoneyValues(values) {
  return [...new Map(
    values.filter(value => value != null).map(value => [Number(value).toFixed(2), value])
  ).values()];
}

function sectionMoneyCandidates(text, sectionPattern, labelPattern) {
  const sectionStart = text.search(sectionPattern);
  if (sectionStart < 0) return [];

  const tail = text.slice(sectionStart);
  const nextSection = tail.slice(1).search(/\n\s*Kertymä\s+(?:vuoden alusta|edelliseltä vuodelta|palkkakaudelta)\b/i);
  const section = nextSection >= 0 ? tail.slice(0, nextSection + 1) : tail;
  return uniqueMoneyValues(allNumbersAfterLabel(section, labelPattern));
}

function sectionMoney(text, sectionPattern, labelPattern) {
  return sectionMoneyCandidates(text, sectionPattern, labelPattern)[0] ?? null;
}

function parallelCumulativeSummary(text, taxableLabel) {
  const lines = textLines(text);
  const columnRe = /Kertymä\s+(palkkakaudelta|vuoden alusta|edelliseltä vuodelta)\b/gi;
  const index = lines.findIndex(line =>
    /Kertymä\s+palkkakaudelta\b/i.test(line) &&
    /Kertymä\s+vuoden alusta\b/i.test(line)
  );
  if (index < 0) return null;

  // PDF.js's line renderer sorts text by horizontal position. The header order,
  // NOT the numeric position alone, decides the meaning of each column.
  const names = {
    "palkkakaudelta": "period",
    "vuoden alusta": "ytd",
    "edelliseltä vuodelta": "previous"
  };
  const columns = [...lines[index].matchAll(columnRe)]
    .map(match => names[match[1].toLocaleLowerCase("fi-FI")]);
  const uniqueHeaders = new Set(columns);
  const headerValid = columns.length >= 2 && columns.length <= 3 &&
    uniqueHeaders.size === columns.length &&
    uniqueHeaders.has("period") && uniqueHeaders.has("ytd");
  const following = lines.slice(index + 1, index + 22);

  function collect(label) {
    const re = new RegExp(label.source + "\\s+(" + MONEY_RE + ")", "gi");
    const observations = following.map(line => [...line.matchAll(re)]
      .map(match => fiNumber(match[1]))
      .filter(value => value != null)
    ).filter(values => values.length);

    if (!observations.length) return { values: null, observations: [], uncertain: false };
    const complete = observations.filter(values => values.length === columns.length);
    const incomplete = observations.some(values => values.length !== columns.length);
    const key = values => values.map(value => value.toFixed(2)).join("|");
    const inconsistent = complete.some(values => key(values) !== key(complete[0]));
    const uncertain = !headerValid || incomplete || inconsistent || !complete.length;
    const values = uncertain ? null : Object.fromEntries(columns.map((name, i) => [name, complete[0][i]]));
    // Never discard observed numbers simply because a row is incomplete.
    return { values, observations, uncertain };
  }

  return {
    columns,
    headerValid,
    taxable: collect(taxableLabel),
    withholding: collect(/Ennakonpidätys\b/i)
  };
}

function inferUnlabeledTaxablePair(values) {
  const all = values.filter(value => value != null);
  const unique = uniqueMoneyValues(all);

  if (all.length >= 2 && unique.length === 1) {
    return { grossPay: unique[0], ytdTaxableIncome: unique[0] };
  }

  if (unique.length !== 2) return { grossPay: null, ytdTaxableIncome: null };
  const sorted = [...unique].sort((a, b) => a - b);
  if (sorted[0] * 2 > sorted[1]) return { grossPay: null, ytdTaxableIncome: null };
  return { grossPay: sorted[0], ytdTaxableIncome: sorted[1] };
}

function inlineTaxableTriple(text, labelPattern) {
  for (const line of text.split("\n")) {
    const values = allNumbersAfterLabel(line, labelPattern);
    if (values.length === 3) {
      return {
        grossPay: values[0],
        ytdTaxableIncome: values[1],
        previousYearTaxableIncome: values[2]
      };
    }
  }
  return null;
}

function moneyInNearbySection(text, sectionPattern, labelPattern, maxChars = 900) {
  const sectionStart = text.search(sectionPattern);
  if (sectionStart < 0) return null;
  const section = text.slice(sectionStart, sectionStart + maxChars);
  return matchOne(section, [new RegExp(`${labelPattern.source}\\s+(${MONEY_RE})`, "i")], fiNumber);
}


function withholdingRows(text) {
  return text.split("\n")
    .map(line => line.trim())
    .filter(line => /^90000\s+Ennakonpidätys\b/i.test(line));
}

function taxCardAccumulationFromWithholdingRows(text, grossPay, ytdTaxableIncome) {
  const allCandidates = [];
  const plausibleCandidates = [];

  for (const line of withholdingRows(text)) {
    const values = [...line.matchAll(new RegExp(MONEY_RE, "g"))]
      .map(match => fiNumber(match[0]))
      .filter(value => value != null && value > 0);

    for (const value of values) {
      allCandidates.push(value);

      if (ytdTaxableIncome != null && value > ytdTaxableIncome * 1.10) continue;
      if (
        grossPay != null &&
        ytdTaxableIncome != null &&
        ytdTaxableIncome > grossPay * 2 &&
        value < grossPay * 0.5
      ) continue;
      plausibleCandidates.push(value);
    }
  }

  if (plausibleCandidates.length) return Math.max(...plausibleCandidates);
  return allCandidates.length ? Math.max(...allCandidates) : null;
}

function field(value, confidence, source, diagnostics = {}) {
  return { value, confidence: value == null ? 0 : confidence, source, ...diagnostics };
}

export const PARSER_VERSION = "0.6.3";

// Only the name of a row tells its kind. Every payroll system numbers its rows in
// its own way: 20040 is overtime in one and a parking space in another.
export const payLineCategory = label => categoryFromLabel(label);

// Swedish and English names. A name that fits two kinds takes the first one.
const FOREIGN_NAMES = [
  ["overtime_50", /(?:övertid|overtime).*\b50\b/], ["overtime_100", /(?:övertid|overtime).*\b100\b/],
  ["sunday", /söndag|sunday/], ["saturday", /lördag|saturday/], ["evening", /kvällstillägg|evening/], ["night", /natttillägg|nattillägg|night/],
  ["shift", /skifttillägg|shift (?:allowance|supplement|premium)/],
  ["holiday_bonus", /semesterpremie|semesterpenning|holiday bonus/], ["holiday_compensation", /semesterersättning|holiday compensation/], ["holiday_pay", /semesterlön|(?:holiday|vacation|annual leave) pay/],
  ["public_holiday", /söckenhelg|helgersättning|public holiday/], ["sick_pay", /sjuklön|sick (?:pay|leave)/],
  ["worktime_bank_use", /arbetstidsbank.*(?:uttag|använd)|(?:working|work) time bank.*(?:use|withdraw)/], ["worktime_bank_add", /arbetstidsbank.*(?:överför|insätt|tillägg)|(?:working|work) time bank.*(?:add|deposit|transfer)/],
  ["incentive", /resultatpremie|\bbonus\b(?!.*holiday)|commission|provision/],
  ["on_call", /beredskap|\bjour|on[- ]call|stand[- ]?by/],
  ["piecework", /ackord|piece ?work/],
  ["base", /månadslön|timlön|grundlön|monthly (?:salary|pay)|hourly (?:pay|wage)|basic (?:pay|salary)/]
];

function categoryFromLabel(label) {
  const s = String(label || "").toLocaleLowerCase("fi-FI");
  const foreign = FOREIGN_NAMES.find(([, name]) => name.test(s));
  if (foreign) return foreign[0];
  if (/kuukausipalk|\bkk-?palk|tuntipalk|aikapalk|peruspalk|kiinteä ?palk|teht(?:ävä|\.)? ?koht|^palkka$/.test(s) && !/oikaisu|korjaus|vähenn/.test(s)) return "base";
  if (/(?:ylityö|\byt\b)/.test(s) && /100/.test(s) && /vrk/.test(s)) return "overtime_100_daily";
  if (/(?:ylityö|\byt\b)/.test(s) && /50/.test(s) && /vko/.test(s)) return "overtime_50_weekly";
  if (/(?:ylityö|\byt\b)/.test(s) && /100/.test(s) && /vko/.test(s)) return "overtime_100_weekly";
  if (/(?:ylityö|\byt\b)/.test(s) && /50/.test(s)) return "overtime_50";
  if (/(?:ylityö|\byt\b)/.test(s) && /100/.test(s)) return "overtime_100";
  // The basic pay of overtime hours. The hours are counted from the increase.
  if (/ylityö/.test(s)) return "overtime_base";
  if (/sunnuntai/.test(s)) return "sunday";
  if (/viikkovapaa|viikkolepo/.test(s)) return "weekly_rest";
  if (/työaikapank/.test(s) && /käytt/.test(s)) return "worktime_bank_use";
  if (/työaikapank/.test(s) && /lisä|siirto|pankkiin/.test(s)) return "worktime_bank_add";
  if (/työajan jousto|liukuma/.test(s)) return "worktime_flex";
  if (/työajan ?lyhenn|\btas-?v|pekkas/.test(s)) return "worktime_reduction";
  if (/palkkiotyö|urakka/.test(s)) return "piecework";
  if (/palkkio|bonus|tulos/.test(s)) return "incentive";
  if (/vuorolisä/.test(s)) return "shift";
  if (/lauantai/.test(s)) return "saturday";
  if (/iltalisä|iltatyö|iltavuoro|\bilta\b/.test(s)) return "evening";
  if (/yölisä|yötyö|yövuoro|\byö\b/.test(s)) return "night";
  if (/lomaraha|lomaltapaluu/.test(s)) return "holiday_bonus";
  if (/lomakorvau/.test(s)) return "holiday_compensation";
  if (/lomapalk|lomap\b|vuosiloma|loma-ajan/.test(s)) return "holiday_pay";
  if (/arkipyhä|itsenäisyyspäiv/.test(s)) return "public_holiday";
  if (/varallaolo|päivystys/.test(s)) return "on_call";
  if (/päiväraha|kilometrikorv|km-korv|ateriakorv|matkakorv|matkakulu/.test(s) && !/sairaus|vakuutus/.test(s)) return "expense_allowance";
  if (/luontoisetu|(?:ravinto|auto|puhelin|asunto|polkupyörä)etu/.test(s)) return "benefit";
  if (/ulosotto|ulosmittaus|palkkaennakko/.test(s)) return "other_deduction";
  if (/ennakonpidätys/.test(s)) return "withholding";
  if (/tyel|eläke/.test(s)) return "pension";
  if (/työttömyys/.test(s)) return "unemployment_insurance";
  if (/liitto|jäsenmaks/.test(s)) return "union_fee";
  // Pay for the time of an illness is income; the insurance payment is not.
  if (/sairaus|sairas/.test(s) && /palk|ajan|loma|poissaolo/.test(s) && !/maksu|vakuutus|kassa|päiväraha/.test(s)) return "sick_pay";
  if (/sairaus/.test(s)) return "sickness_fund";
  return "unknown";
}

function parsePayLines(text) {
  const lines = [];
  const numberToken = String.raw`-?\d+(?:[ \u00A0]\d{3})*(?:,\d+)?`;
  const rowRegex = new RegExp(`^(\\d{4,6})\\s+(.+?)\\s+(${numberToken})(?:\\s*(h|t|tuntia|pvä|pv|kpl|km))?(?:\\s+(${numberToken}))?(?:\\s+(${numberToken}))?$`, "i");

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    const m = line.match(rowRegex);
    if (!m) continue;

    const code = m[1];
    const label = m[2].trim();
    const numbers = [m[3], m[5], m[6]].filter(Boolean).map(fiNumber).filter(v => v != null);
    if (!label || !numbers.length) continue;

    const category = payLineCategory(label);
    let quantity = null;
    let unitPrice = null;
    let amount = null;

    if (category === "withholding") {
      amount = numbers.at(-1) ?? null;
    } else if (numbers.length >= 3) {
      quantity = numbers[0];
      unitPrice = numbers[numbers.length - 2];
      amount = numbers.at(-1);
    } else if (numbers.length === 2) {
      quantity = numbers[0];
      amount = numbers[1];
    } else {
      amount = numbers[0];
    }

    lines.push({
      code,
      label,
      category,
      quantity,
      unitType: quantity == null ? null : m[4]?.toLowerCase() ?? "unit",
      unitPrice,
      amount
    });
  }
  return lines;
}

const DEDUCTION_CATEGORIES = new Set(["withholding", "pension", "unemployment_insurance", "union_fee", "sickness_fund", "other_deduction"]);

const OUTSIDE_PAY = new Set([...DEDUCTION_CATEGORIES, "expense_allowance"]);
const cents = lines => Math.round(lines.reduce((total, line) => total + (line.amount ?? 0), 0) * 100);
/** Do the rows above the deductions add up to the gross pay, with or without a benefit? */
export function paysGross(lines, gross) {
  const from = lines.findIndex(line => DEDUCTION_CATEGORIES.has(line.category));
  const pay = lines.slice(0, Math.max(0, from)).filter(line => !OUTSIDE_PAY.has(line.category));
  return gross != null && pay.length > 0 && [pay, pay.filter(line => line.category !== "benefit")].some(rows => cents(rows) === Math.round(gross * 100));
}
/**
 * Below the deductions a payslip can print facts with a number: earnings of the
 * holiday year, days of holiday, wage factors, or a holiday bonus once more. They
 * are left out when the rows before them give the paid amount to the cent. Nothing
 * is left out when every row is needed or when no such place is found.
 */
export function withoutFacts(lines, net) {
  const from = lines.findIndex(line => DEDUCTION_CATEGORIES.has(line.category));
  if (from < 0 || net == null) return lines;
  const paid = rows => cents(rows.filter(line => line.category !== "benefit")) === Math.round(net * 100);
  if (paid(lines)) return lines;
  const later = lines.filter((line, index) => index > from && !line.code && !DEDUCTION_CATEGORIES.has(line.category));
  for (let count = 0; count < later.length; count++) {
    const facts = new Set(later.slice(count)), rest = lines.filter(line => !facts.has(line));
    if (paid(rest)) return rest;
  }
  return lines;
}

// The rows by their place on the paper, with or without a pay code. The text rows
// only add coded rows that the places did not explain, never when the pay is
// already explained to the cent: the rest is then information, such as a balance.
function positionedPayLines(layout, textRows, gross, withholding, net) {
  const { rows, gap } = readPayRows(layout, gross, withholding == null ? null : Math.abs(withholding));
  const placed = rows.map(({ code, label, kind, quantity, unitType, unitPrice, amount }) => {
    const byName = payLineCategory(label);
    if (unitType === "unit" && textRows.some(row => row.code && row.code === code && row.quantity === quantity && row.unitType === "h")) unitType = "h";
    return { code, label, category: kind && !(kind === "other_deduction" && byName !== "unknown") ? kind : byName, quantity, unitType, unitPrice, amount };
  });
  // Some systems print deductions without a minus. A saved deduction is negative.
  // The tax can have another sign than the rest, so each kind is looked at alone.
  const deductions = placed.filter(line => DEDUCTION_CATEGORIES.has(line.category));
  const plain = lines => lines.reduce((total, line) => total + line.amount, 0) > 0;
  const insurance = deductions.filter(line => line.category !== "withholding");
  const unnamed = plain(insurance.length ? insurance : deductions) ? placed.slice(placed.indexOf(deductions[0]) + 1).filter(line => line.category === "unknown") : [];
  for (const category of DEDUCTION_CATEGORIES) {
    const same = deductions.filter(line => line.category === category);
    if (plain(same)) for (const line of same) line.amount = -line.amount;
  }
  for (const line of unnamed) line.amount = -line.amount;
  const missing = gap === 0 ? [] : textRows.filter(line => !placed.some(other => other.code === line.code));
  // A pay row that only the text gave stands with the other pay rows.
  const from = placed.findIndex(line => DEDUCTION_CATEGORIES.has(line.category));
  const all = !placed.length ? textRows : from < 0 ? [...placed, ...missing] : [...placed.slice(0, from), ...missing, ...placed.slice(from)];
  const payLines = withoutFacts(all, net);
  const rowGap = !placed.length ? null : gap !== 0 && paysGross(payLines, gross) ? 0 : gap;
  // The rows from the gross pay to the paid amount. A benefit is not paid in money.
  const paid = payLines.filter(line => line.category !== "benefit").reduce((total, line) => total + (line.amount ?? 0), 0);
  return { payLines, rowGap, netGap: placed.length && net != null ? Math.round((net - paid) * 100) / 100 || 0 : null };
}

// One payslip can have several rows of the same kind, for example a correction.
function unitsOf(lines, category) {
  const rows = lines.filter(line => line.category === category && line.quantity != null);
  return rows.length ? Math.round(rows.reduce((sum, line) => sum + line.quantity, 0) * 100) / 100 : null;
}

function sumLineValues(lines, categories, key) {
  return lines
    .filter(line => categories.includes(line.category) && line[key] != null)
    .reduce((sum, line) => sum + Number(line[key]), 0);
}

function detectSourceProfile(text) {
  const legacyHeader = /\bPALKKAERITTELY\b/i.test(text);
  const legacyPayHeader = /Palkkaustiedot/i.test(text) && /\bYlityöh\/v\b/i.test(text);
  const legacySummaryRow = /Kauden tiedot\s+Ver\.al\.ans\s+Rahapalkka\s+Enn\.pid/i.test(text);
  if (legacyHeader && legacyPayHeader && legacySummaryRow) {
    return "legacy-table-fi-v1";
  }
  return "generic-text-pdf";
}

export function structureSignals(inputText) {
  const text = cleanText(inputText);
  const rules = [
    ["title:palkkalaskelma", /palkkalaskelma|palkkatodistus|palkanmaksun\s+yhteenveto/i],
    ["title:palkkaerittely", /palkkaerittely/i],
    ["label:palkkakausi", /palkkakausi|(?:^|\n)\s*jakso\b/im],
    ["label:maksupaiva", /maksupäivä|maksupvm|palkanmaksupäivä/i],
    ["section:kauden-tiedot", /kauden tiedot|veronalainen\s+(?:ansio|palkka)\s*\/\s*kausi/i],
    ["section:vuoden-tiedot", /vuoden[\s\S]{0,40}(?:al\.tiedot|vuoden alusta)|vuositulo\s+tähän\s+asti/i],
    ["label:ver-al-ans", /ver\.al\.ans|ennakonpid[^\n]{0,20}al\.\s*tul|veronalainen\s+(?:ansio|palkka)/i],
    ["label:ennakonpidatys", /ennakonpid/i],
    ["label:tuloraja", /tuloraja|vuosituloraja/i],
    ["section:erittely", /\berittely\b|palkan\s+osat/i]
  ];
  return rules.filter(([, re]) => re.test(text)).map(([key]) => key);
}

function parseLegacyTable(text, lines, payLines) {
  const periodWindow = text.slice(Math.max(0, text.search(/Palkkakausi/i)), Math.max(0, text.search(/Palkkakausi/i)) + 320);
  const periodDates = [...periodWindow.matchAll(/\d{1,2}\.\d{1,2}\.\d{4}/g)].map(m => isoDate(m[0]));
  const payDateWindowIndex = text.search(/Maksupvm/i);
  const payDateWindow = payDateWindowIndex >= 0 ? text.slice(payDateWindowIndex, payDateWindowIndex + 180) : "";
  const payDate = matchOne(payDateWindow, [/(\d{1,2}\.\d{1,2}\.\d{4})/], isoDate);

  const periodSummary = numbersInLine(lineAfter(lines, line => /Kauden tiedot/i.test(line) && /Maksetaan/i.test(line)));
  const grossPay = periodSummary[0] ?? null;
  const cashPay = periodSummary[1] ?? null;
  const withholdingPeriod = periodSummary[2] ?? null;
  const netPay = periodSummary.at(-1) ?? null;

  const yearRow = lineAfter(lines, line => /^Vuoden\b/i.test(line) && /Ver\.al\.ans/i.test(line));
  const yearSummary = numbersInLine(yearRow);
  const ytdTaxable = yearSummary[0] ?? null;
  const withholdingYtd = yearSummary[3] ?? null;

  const previousRow = lineAfter(lines, line => /Ed\.v\.ansio/i.test(line));
  const previousValues = numbersInLine(previousRow);
  const previousYearTaxable = previousValues.length >= 3 ? previousValues[2] : null;

  const taxInfo = matchOne(text, [/(\d+(?:,\d+)?)\s*\/\s*(\d+(?:,\d+)?)\s+([\d\s]+,\d{2})\s+/i], (base, m) => ({
    base: fiNumber(base), additional: fiNumber(m[2]), limit: fiNumber(m[3])
  }));

  const payHeaderValues = numbersInLine(lineAfter(lines, line => /Palkkaustiedot/i.test(line) && /\bKTA\b/i.test(line)));
  const kta = payHeaderValues.length >= 4 ? payHeaderValues[3] : null;
  const ppValues = numbersInLine(lineAfter(lines, line => /\bPP\b/i.test(line) && /Ylityöh\/v/i.test(line)));
  const pp = ppValues.length >= 3 ? ppValues[2] : null;

  const otDaily = unitsOf(payLines, "overtime_100_daily") ?? null;
  const ot50Weekly = unitsOf(payLines, "overtime_50_weekly") ?? null;
  const ot100Weekly = unitsOf(payLines, "overtime_100_weekly") ?? null;
  const overtimeCategories = ["overtime_100_daily", "overtime_50_weekly", "overtime_100_weekly", "overtime_50", "overtime_100"];
  const overtimeLines = payLines.filter(line => overtimeCategories.includes(line.category));
  const hasParsedEarningsLines = payLines.length > 0 &&
    !payLines.some(line => line.category === "unknown") &&
    payLines.some(line => !["withholding", "pension", "unemployment_insurance", "union_fee", "sickness_fund"].includes(line.category));
  const overtimeHours = overtimeLines.length
    ? sumLineValues(payLines, overtimeCategories, "quantity")
    : hasParsedEarningsLines ? 0 : null;
  const overtimeCompensation = overtimeLines.length
    ? sumLineValues(payLines, overtimeCategories, "amount")
    : hasParsedEarningsLines ? 0 : null;

  return {
    payPeriodStart: field(periodDates[0] ?? null, 0.98, "Palkkakausi / legacy-taulukko"),
    payPeriodEnd: field(periodDates[1] ?? null, 0.98, "Palkkakausi / legacy-taulukko"),
    payDate: field(payDate, 0.98, "Maksupvm / legacy-taulukko"),
    grossPay: field(grossPay, 0.98, "Kauden tiedot → Ver.al.ans"),
    netPay: field(netPay, 0.98, "Kauden tiedot → Maksetaan"),
    ytdTaxableIncome: field(ytdTaxable, 0.98, "Vuoden al.tiedot → Ver.al.ans"),
    previousYearTaxableIncome: field(previousYearTaxable, 0.90, "Ed.v.ansio"),
    taxCardAccumulatedIncome: field(null, 0, "Kumul. ansion merkitys varmistetaan useammasta laskelmasta"),
    withholdingPeriod: field(withholdingPeriod, 0.96, "Kauden tiedot → Enn.pid"),
    withholdingYtd: field(withholdingYtd, 0.94, "Vuoden al.tiedot → Enn.pid"),
    taxRate: field(taxInfo?.base ?? null, 0.98, "Perus/lisä%"),
    taxLimit: field(taxInfo?.limit ?? null, 0.98, "Tuloraja/vv"),
    additionalRate: field(taxInfo?.additional ?? null, 0.98, "Perus/lisä%"),
    kta: field(kta, 0.96, "Palkkaustiedot → KTA"),
    pp: field(pp, 0.95, "Palkkaustiedot → PP"),
    overtime100DailyHours: field(otDaily, 0.98, "Palkkarivi / OT 100 % vrk"),
    overtime50WeeklyHours: field(ot50Weekly, 0.98, "Palkkarivi / OT 50 % vko"),
    overtime100WeeklyHours: field(ot100Weekly, 0.98, "Palkkarivi / OT 100 % vko"),
    overtimeHours: field(overtimeHours, 0.98, "Normalisoitujen OT-rivien summa"),
    overtimeCompensation: field(overtimeCompensation, 0.96, "Normalisoitujen OT-rivien summa"),
    sundayHours: field(unitsOf(payLines, "sunday") ?? null, 0.98, "Palkkarivi / sunnuntai"),
    weeklyRestHours: field(unitsOf(payLines, "weekly_rest") ?? null, 0.98, "Palkkarivi / viikkovapaa"),
    worktimeBankUseHours: field(unitsOf(payLines, "worktime_bank_use") ?? null, 0.90, "Palkkarivi / työaikapankki"),
    worktimeBankAddHours: field(unitsOf(payLines, "worktime_bank_add") ?? null, 0.90, "Palkkarivi / työaikapankki"),
    cashPay: field(cashPay, 0.96, "Kauden tiedot → Rahapalkka"),
    taxableBenefits: field(null, 0, "Ei tallenneta YTD-luontoisetua kauden etuna"),
    taxExemptBenefits: field(null, 0, "Ei vielä parseroitua lähdettä"),
    preTaxSalaryAdjustment: field(null, 0, "Ei vielä parseroitua lähdettä")
  };
}

function parseGeneric(text, payLines) {
  const period = matchOne(text, [
    /Palkkakausi(?:\s+\d{4}\/\d+)?\s+(\d{1,2}\.\d{1,2}\.\d{4})\s*[-–—]\s*(\d{1,2}\.\d{1,2}\.\d{4})/i,
    /(?:^|\n)\s*Jakso\s+(\d{1,2}\.\d{1,2}\.\d{4})\s*[-–—]\s*(\d{1,2}\.\d{1,2}\.\d{4})/im
  ], (start, m) => ({ start: isoDate(start), end: isoDate(m[2]) }));

  const payDate = matchOne(text, [
    /(?:Maksupäivä|Palkanmaksupäivä|Maksupvm)\s+(\d{1,2}\.\d{1,2}\.\d{4})/i
  ], isoDate);
  const netPayCandidates = allNumbersAfterLabel(
    text,
    /(?:Maksetaan|Käteen\s+maksettava|Nettopalkka|Netto)/i
  );
  const uniqueNetPayCandidates = [...new Map(
    netPayCandidates.map(value => [Number(value).toFixed(2), value])
  ).values()];
  const netPay = uniqueNetPayCandidates[0] ?? null;
  const netPayConflict = uniqueNetPayCandidates.length > 1;

  const taxableLabel = /Ennakonpid(?:ä|\.)?\s*\.??\s*al\.??\s*tul(?:o)?/i;
  const parallel = parallelCumulativeSummary(text, taxableLabel);
  const taxable = allNumbersAfterLabel(text, taxableLabel);
  const inlineTaxable = inlineTaxableTriple(text, taxableLabel);
  const periodSectionTaxable = moneyInNearbySection(text, /Kauden\s+tiedot/i, /Ver\.al\.ans/i);
  const yearSectionTaxable = moneyInNearbySection(text, /Vuoden\s+tiedot/i, /Ver\.al\.ans/i);
  const periodCumulativeCandidates = parallel
    ? (parallel.taxable.values ? [parallel.taxable.values.period] : [])
    : sectionMoneyCandidates(text, /Kertymä\s+palkkakaudelta/i, taxableLabel);
  const periodCumulativeTaxable = periodCumulativeCandidates[0] ?? null;

  const yearCumulativeCandidates = parallel
    ? (parallel.taxable.values ? [parallel.taxable.values.ytd] : [])
    : sectionMoneyCandidates(text, /Kertymä\s+vuoden alusta/i, taxableLabel);
  const yearCumulativeTaxable = yearCumulativeCandidates[0] ?? null;
  // Compare other YTD observations after explicit values have been extracted.

  const previousYearCumulativeTaxable = parallel
    ? (parallel.taxable.values?.previous ?? null)
    : sectionMoney(text, /Kertymä\s+edelliseltä vuodelta/i, taxableLabel);
  const explicitGrossPay = matchOne(text, [
    new RegExp(`(?:Veronalainen\\s+(?:palkka|ansio)(?:\\s*\\/\\s*kausi|\\s+palkkakaudelta)?|Kauden\\s+veronalainen\\s+(?:palkka|ansio))\\s+(${MONEY_RE})`, "i"),
    new RegExp(`(?:^|\\n)\\s*Ver\\.al\\.ans\\s+(${MONEY_RE})`, "im")
  ], fiNumber);
  const explicitYtdTaxable = matchOne(text, [
    new RegExp(`(?:Vuositulo\\s+tähän\\s+asti|Veronalainen\\s+(?:YTD|vuoden\\s+alusta)|Vuoden\\s+veronalainen\\s+(?:tulo|ansio))\\s+(${MONEY_RE})`, "i")
  ], fiNumber);
  const explicitPreviousYearTaxable = matchOne(text, [
    new RegExp(`(?:Edellisen\\s+vuoden\\s+veronalainen\\s+(?:tulo|ansio)|Veronalainen\\s+edellinen\\s+vuosi)\\s+(${MONEY_RE})`, "i")
  ], fiNumber);

  // Gather ALL independently labeled pay-period observations. In particular,
  // "Veronalainen palkka / kausi" was being parsed but silently ignored by
  // the earlier cross-source consistency gate. Do not use an unqualified
  // "Ver.al.ans" here: that label may belong to a separate YTD section.
  const explicitPeriodGrossCandidates = uniqueMoneyValues(allNumbersAfterLabel(
    text,
    /(?:Veronalainen\s+(?:palkka|ansio)\s*(?:\/\s*kausi|palkkakaudelta)|Kauden\s+veronalainen\s+(?:palkka|ansio))/i
  ));
  const periodGrossCandidates = uniqueMoneyValues([
    periodSectionTaxable, ...periodCumulativeCandidates, ...explicitPeriodGrossCandidates
  ]);
  const periodCumulativeConflict = periodGrossCandidates.length > 1;

  const yearTaxableCandidates = uniqueMoneyValues([
    yearSectionTaxable, ...yearCumulativeCandidates, explicitYtdTaxable
  ]);
  const yearCumulativeConflict = yearTaxableCandidates.length > 1;

  const semanticallyAttributed = new Set(
    [periodSectionTaxable, periodCumulativeTaxable, yearSectionTaxable, yearCumulativeTaxable, previousYearCumulativeTaxable, explicitGrossPay, explicitYtdTaxable, explicitPreviousYearTaxable]
      .filter(value => value != null)
      .map(value => Number(value).toFixed(2))
  );
  const unattributedTaxable = taxable.filter(
    value => !semanticallyAttributed.has(Number(value).toFixed(2))
  );
  const inferredUnlabeled = inferUnlabeledTaxablePair(
    semanticallyAttributed.size ? unattributedTaxable : taxable
  );

  const grossPay = periodSectionTaxable
    ?? periodCumulativeTaxable
    ?? explicitGrossPay
    ?? (parallel ? null : inlineTaxable?.grossPay)
    ?? (parallel ? null : inferredUnlabeled.grossPay)
    ?? null;
  const ytdTaxable = yearSectionTaxable
    ?? yearCumulativeTaxable
    ?? explicitYtdTaxable
    ?? (parallel ? null : inlineTaxable?.ytdTaxableIncome)
    ?? (parallel ? null : inferredUnlabeled.ytdTaxableIncome)
    ?? null;
  const previousYearTaxable = explicitPreviousYearTaxable
    ?? previousYearCumulativeTaxable
    ?? (parallel ? null : inlineTaxable?.previousYearTaxableIncome)
    ?? null;

  const withholdingNegatives = [...text.matchAll(new RegExp(`Ennakonpidätys\\s+(-\\s*\\d[\\d\\s\\u00A0]*,\\d{2})`, "gi"))]
    .map(match => fiNumber(match[1]))
    .filter(value => value != null);
  const withholdingPeriod = parallel
    ? (parallel.withholding.values?.period ?? null)
    : (sectionMoney(text, /Kertymä\s+palkkakaudelta/i, /Ennakonpidätys/i)
      ?? moneyInNearbySection(text, /Kauden\s+tiedot/i, /(?:Enn\.pid|Ennakonpidätys)/i)
      ?? withholdingNegatives[0] ?? null);
  const withholdingYtd = parallel
    ? (parallel.withholding.values?.ytd ?? null)
    : (sectionMoney(text, /Kertymä\s+vuoden alusta/i, /Ennakonpidätys/i)
      ?? moneyInNearbySection(text, /Vuoden\s+tiedot/i, /(?:Enn\.pid|Ennakonpidätys)/i)
      ?? withholdingNegatives[1] ?? null);
  const explicitTaxCardAccumulation = matchOne(text, [
    new RegExp(`(?:Nykyisen\\s+)?Verokortin\\s+kertymä\\s+(${MONEY_RE})`, "i")
  ], fiNumber);
  const taxCardAccumulatedIncome = explicitTaxCardAccumulation
    ?? taxCardAccumulationFromWithholdingRows(text, grossPay, ytdTaxable);

  const combinedTaxRates = matchOne(text, [
    /Perus\/lisä\s*%?\s+(\d+(?:,\d+)?)\s*%?\s*\/\s*(\d+(?:,\d+)?)\s*%?/i
  ], (base, m) => ({ base: fiNumber(base), additional: fiNumber(m[2]) }));

  const taxRate = combinedTaxRates?.base ?? matchOne(text, [
    /Perusprosentti\s*\(\s*0\s*-\s*[\d\s]+,\d{2}\s*€?\s*\)\s*(\d+(?:,\d+)?)\s*%/i,
    /Prosentti1\s+(\d+(?:,\d+)?)\s*%/i,
    /Pidätysprosentti\s+(\d+(?:,\d+)?)\s*%/i
  ], fiNumber);
  const taxLimit = matchOne(text, [
    new RegExp(`Perusprosentti\\s*\\(\\s*0\\s*-\\s*(${MONEY_RE})\\s*€?\\s*\\)`, "i"),
    new RegExp(`Tuloraja(?:\\/vv)?\\s+(${MONEY_RE})`, "i"),
    new RegExp(`Vuosituloraja\\s+(${MONEY_RE})`, "i")
  ], fiNumber);
  const additionalRate = combinedTaxRates?.additional ?? matchOne(text, [
    /Lisäprosentti\s+(\d+(?:,\d+)?)\s*%/i,
    /Prosentti2\s+(\d+(?:,\d+)?)\s*%/i
  ], fiNumber);

  const kta = matchOne(text, [/(?:^|\n)\s*KTA\s+(\d+(?:,\d+)?)/im], fiNumber);
  const pp = matchOne(text, [/(?:^|\n|\s)PP\s+(\d+(?:,\d+)?)/im], fiNumber);

  // The text is asked only when no row of the kind was read. A row whose hours do
  // not give its amount must not get them back from here.
  const unitsOrNamed = (category, labelPattern) => payLines.some(line => line.category === category) ? unitsOf(payLines, category) : namedUnits(text, labelPattern);
  const otDaily = unitsOrNamed("overtime_100_daily", "Ylityö\\s+100\\s*%\\s*vrk");
  const ot50Weekly = unitsOrNamed("overtime_50_weekly", "Ylityö\\s+50\\s*%\\s*vko");
  const ot100Weekly = unitsOrNamed("overtime_100_weekly", "Ylityö\\s+100\\s*%\\s*vko");
  const overtimeCategories = ["overtime_100_daily", "overtime_50_weekly", "overtime_100_weekly", "overtime_50", "overtime_100"];
  const overtimeLines = payLines.filter(line => overtimeCategories.includes(line.category));
  const hasParsedEarningsLines = payLines.length > 0 &&
    !payLines.some(line => line.category === "unknown") &&
    payLines.some(line => !["withholding", "pension", "unemployment_insurance", "union_fee", "sickness_fund"].includes(line.category));
  const overtimeHours = overtimeLines.length
    ? sumLineValues(payLines, overtimeCategories, "quantity")
    : hasParsedEarningsLines ? 0 : null;
  const overtimeCompensation = overtimeLines.length
    ? sumLineValues(payLines, overtimeCategories, "amount")
    : hasParsedEarningsLines ? 0 : null;

  const cashPay = matchOne(text, [new RegExp(`(?:Rahapalkka|Käteispalkka)\\s+(${MONEY_RE})`, "i")], fiNumber);

  return {
    payPeriodStart: field(period?.start ?? null, 0.99, "Palkkakausi"),
    payPeriodEnd: field(period?.end ?? null, 0.99, "Palkkakausi"),
    payDate: field(payDate, 0.99, "Maksupäivä / palkanmaksupäivä"),
    grossPay: field(
      grossPay,
      (periodCumulativeConflict || (parallel && (!parallel.headerValid || parallel.taxable.uncertain))) ? 0.50 : 0.97,
      periodCumulativeConflict ? "Ristiriitaiset kauden bruttohavainnot" : parallel?.taxable.uncertain ? `Epäselvä kertymärivi, havainnot: ${JSON.stringify(parallel.taxable.observations)}` : "Veronalainen ansio / palkkakausi",
      periodCumulativeConflict ? { conflict: true, candidates: periodGrossCandidates } : parallel?.taxable.uncertain ? { evidenceIssue: true, candidates: parallel.taxable.observations.flat() } : {}
    ),
    netPay: field(
      netPay,
      netPayConflict ? 0.50 : 0.99,
      netPayConflict ? "Ristiriitaiset Maksetaan / netto -arvot" : "Maksetaan / netto",
      netPayConflict ? { conflict: true, candidates: uniqueNetPayCandidates } : {}
    ),
    ytdTaxableIncome: field(
      ytdTaxable,
      (yearCumulativeConflict || (parallel && (!parallel.headerValid || parallel.taxable.uncertain))) ? 0.50 : 0.96,
      yearCumulativeConflict ? "Ristiriitaiset veronalaiset ansiot / vuoden alusta" : parallel?.taxable.uncertain ? `Epäselvä kertymärivi, havainnot: ${JSON.stringify(parallel.taxable.observations)}` : "Veronalainen ansio / vuoden alusta",
      yearCumulativeConflict ? { conflict: true, candidates: yearTaxableCandidates } : parallel?.taxable.uncertain ? { evidenceIssue: true, candidates: parallel.taxable.observations.flat() } : {}
    ),
    previousYearTaxableIncome: field(previousYearTaxable, parallel?.taxable.uncertain ? 0.50 : 0.85, parallel?.taxable.uncertain ? `Epäselvä edellisen vuoden kertymä, havainnot: ${JSON.stringify(parallel.taxable.observations)}` : "Veronalainen ansio / edellinen vuosi"),
    taxCardAccumulatedIncome: field(taxCardAccumulatedIncome, 0.97, "Verokortin kertymä / 90000 Ennakonpidätys"),
    withholdingPeriod: field(withholdingPeriod, parallel?.withholding.uncertain ? 0.50 : 0.95, parallel?.withholding.uncertain ? `Epäselvä pidätysrivi, havainnot: ${JSON.stringify(parallel.withholding.observations)}` : "Ennakonpidätys / palkkakausi", parallel?.withholding.uncertain ? { evidenceIssue: true, candidates: parallel.withholding.observations.flat() } : {}),
    withholdingYtd: field(withholdingYtd, parallel?.withholding.uncertain ? 0.50 : 0.90, parallel?.withholding.uncertain ? `Epäselvä pidätysrivi, havainnot: ${JSON.stringify(parallel.withholding.observations)}` : "Ennakonpidätys / vuoden alusta", parallel?.withholding.uncertain ? { evidenceIssue: true, candidates: parallel.withholding.observations.flat() } : {}),
    taxRate: field(taxRate, 0.98, "Perusprosentti / Prosentti1"),
    taxLimit: field(taxLimit, 0.98, "Tuloraja"),
    additionalRate: field(additionalRate, 0.98, "Lisäprosentti / Prosentti2"),
    kta: field(kta, 0.98, "KTA"),
    pp: field(pp, 0.95, "PP"),
    overtime100DailyHours: field(otDaily, 0.99, "OT 100 % vrk"),
    overtime50WeeklyHours: field(ot50Weekly, 0.99, "OT 50 % vko"),
    overtime100WeeklyHours: field(ot100Weekly, 0.99, "OT 100 % vko"),
    overtimeHours: field(overtimeHours, 0.99, "Normalisoitujen OT-rivien summa"),
    overtimeCompensation: field(overtimeCompensation, 0.95, "Normalisoitujen OT-rivien summa"),
    sundayHours: field(unitsOrNamed("sunday", "Sunnuntaityö"), 0.99, "Sunnuntaityö"),
    weeklyRestHours: field(unitsOrNamed("weekly_rest", "Viikkovapaakorvaus"), 0.99, "Viikkovapaa"),
    worktimeBankUseHours: field(unitsOrNamed("worktime_bank_use", "Työaikapankista\\s+käyttö"), 0.99, "Työaikapankki / käyttö"),
    worktimeBankAddHours: field(unitsOrNamed("worktime_bank_add", "Työaikapankin\\s+lisäys"), 0.99, "Työaikapankki / lisäys"),
    cashPay: field(cashPay, 0.85, "Rahapalkka"),
    taxableBenefits: field(null, 0, "Ei vielä parseroitua lähdettä"),
    taxExemptBenefits: field(null, 0, "Ei vielä parseroitua lähdettä"),
    preTaxSalaryAdjustment: field(null, 0, "Ei vielä parseroitua lähdettä")
  };
}

function documentSignals(text) {
  const signals = [
    /palkkalaskelma|palkkatodistus|palkkaerittely|palkanmaksun\s+yhteenveto/i,
    /palkkakausi|(?:^|\n)\s*jakso\b/im,
    /maksupäivä|maksupvm|palkanmaksupäivä/i,
    /maksetaan|käteen\s+maksettava|nettopalkka|kauden tiedot/i,
    /ennakonpid|veronalainen\s+(?:ansio|palkka)|vuositulo\s+tähän\s+asti/i,
    /tuloraja|vuosituloraja|perusprosentti|pidätysprosentti|prosentti1|perus\/lisä%/i
  ];
  return signals.filter(re => re.test(text)).length;
}

const LAYOUT_FIELDS = ["payDate", "payPeriodStart", "payPeriodEnd", "grossPay", "netPay", "ytdTaxableIncome",
  "cashPay", "withholdingPeriod", "withholdingYtd", "previousYearTaxableIncome"];
const CORE_AMOUNTS = ["grossPay", "netPay", "ytdTaxableIncome"];
const SIDE_AMOUNTS = ["cashPay", "withholdingPeriod", "withholdingYtd", "previousYearTaxableIncome"];

// Adds what the position-based reader found. The line-based parser keeps its
// own clear findings. When both are sure and disagree, the user decides.
function mergeLayoutFields(fields, found) {
  let used = false;
  for (const key of LAYOUT_FIELDS) {
    const extra = found.fields[key];
    if (!extra) continue;
    const own = fields[key];
    const same = own?.value != null && extra.value != null &&
      (typeof own.value === "number" ? Math.abs(Math.abs(own.value) - Math.abs(extra.value)) < 0.005 : own.value === extra.value);
    if (own?.value == null) {
      if (own?.evidenceIssue) continue;
      fields[key] = extra;
      used = true;
    } else if (key === "netPay" && own.conflict && found.verified && !extra.conflict && own.candidates.includes(extra.value)) {
      // "Nettopalkka" and "Maksetaan" may differ by a union fee or a travel
      // allowance. The sums show which one was paid.
      fields[key] = extra;
      used = true;
    } else if ((key === "netPay" || key === "grossPay") && !same && found.verified && !extra.conflict) {
      // Every amount of the pay period fits these two to the cent.
      fields[key] = extra;
      used = true;
    } else if (!same && !own.conflict && CORE_AMOUNTS.includes(key) && !extra.weak) {
      fields[key] = { ...own, confidence: 0.5, conflict: true, candidates: [own.value, extra.value] };
      used = true;
    } else if (key === "payDate" && (!same || extra.confidence < 0.6)) {
      fields[key] = { ...own, confidence: 0.5, source: extra.source };
      used = true;
    } else if (!same && !own.conflict && !CORE_AMOUNTS.includes(key)) {
      // The review shows core values only, so a doubtful one of these would be
      // saved unseen. Use the column-based value when the sums prove the
      // columns, and leave the field empty otherwise.
      fields[key] = found.verified ? extra : { value: null, confidence: 0, source: `Ristiriitaiset havainnot: ${extra.source}` };
      used = true;
    }
  }
  // A new structure whose sums do not match: show every amount in the review,
  // also the ones the line-based parser was sure of.
  const newStructure = CORE_AMOUNTS.some(key => fields[key] && fields[key] === found.fields[key]);
  if (newStructure) {
    // Its side values come from labelled columns only. The line-based parser
    // guesses the year's withholding from the order of the rows.
    for (const key of SIDE_AMOUNTS) {
      const proven = found.verified || key.startsWith("withholding");
      fields[key] = proven && found.fields[key] ? found.fields[key] : { value: null, confidence: 0, source: "Ei varmaa havaintoa" };
    }
  } else if (found.withholdingParts.length > 1 && fields.withholdingYtd?.value != null &&
      found.withholdingParts.some(value => Math.abs(value - Math.abs(fields.withholdingYtd.value)) < 0.005)) {
    fields.withholdingYtd = { value: null, confidence: 0, source: "Kauden pidätys on usealla rivillä" };
    used = true;
  }
  if (!found.verified && newStructure) {
    for (const key of CORE_AMOUNTS) {
      if (fields[key]?.confidence >= 0.95) fields[key] = { ...fields[key], confidence: 0.85, source: `${fields[key].source}, summia ei voitu tarkistaa` };
    }
  }
  if (found.netUnclear && fields.netPay?.value != null && !fields.netPay.conflict) {
    fields.netPay = { ...fields.netPay, confidence: 0.5, source: "Maksettavan rivillä on useita lukuja" };
    used = true;
  }
  return used;
}

// `layout` comes from pdf-reader.js. Plain text still works without it.
export function parsePayslip(inputText, { layout = null } = {}) {
  const text = cleanText(normalizePayslipText(inputText));
  const lines = textLines(text);
  let payLines = parsePayLines(text);
  const sourceProfile = detectSourceProfile(text);
  const found = layout && sourceProfile !== "legacy-table-fi-v1" ? readLayout(layout) : null;
  let rowGap = null, netGap = null;
  if (found) {
    const gross = found.fields.grossPay?.value ?? parseGeneric(text, payLines).grossPay?.value ?? null;
    ({ payLines, rowGap, netGap } = positionedPayLines(layout, payLines, gross, found.fields.withholdingPeriod?.value ?? null,
      found.fields.netPay?.value ?? parseGeneric(text, payLines).netPay?.value ?? null));
  }
  const fields = sourceProfile === "legacy-table-fi-v1"
    ? parseLegacyTable(text, lines, payLines)
    : parseGeneric(text, payLines);

  const layoutUsed = Boolean(found?.looksLikePayslip) && mergeLayoutFields(fields, found);

  const required = ["payDate", "grossPay", "netPay", "ytdTaxableIncome"];
  const requiredFound = required.filter(k => fields[k]?.value != null).length;
  const overallConfidence = requiredFound / required.length;
  const signals = documentSignals(text);
  const documentType = requiredFound >= 3 || ((signals >= 3 || layoutUsed) && requiredFound >= 2) ? "payslip" : "unknown";
  const notices = validate(fields);

  return {
    documentType,
    parserVersion: PARSER_VERSION,
    sourceProfile: layoutUsed ? "layout-table" : sourceProfile,
    fields,
    payLines,
    rowGap,
    netGap,
    overallConfidence,
    signals,
    // Extra signals only for structures the line-based parser did not know, so
    // that structures learned earlier are still recognised.
    structureSignals: [...structureSignals(text), ...(layoutUsed ? found.signals : [])],
    // Withholding is not a core value, so the review has to be told to show it.
    reviewKeys: layoutUsed && !found.verified
      ? ["withholdingPeriod", "withholdingYtd"].filter(key => fields[key]?.value != null && fields[key].confidence < 0.95) : [],
    notices,
    warnings: notices.map(n => n.message)
  };
}

export function validate(fields) {
  const notices = [];
  const v = k => fields[k]?.value;
 
  for (const [key, label] of [
    ["grossPay", "kauden brutto"],
    ["ytdTaxableIncome", "vuoden veronalainen kertymä"],
    ["withholdingPeriod", "kauden ennakonpidätys"],
    ["withholdingYtd", "vuoden ennakonpidätys"]
  ]) {
    if (!fields[key]?.evidenceIssue) continue;
    notices.push({
      level: "blocking",
      code: `ambiguous-parallel-column-${key}`,
      message: `Sarakkeiden ${label} on epäselvä. Havaitut arvot: ${(fields[key].candidates || []).join(" / ") || "ei yksiselitteistä arvoa"}. Tarkista laskelma ennen tallennusta.`,
      fields: [key]
    });
  }

  if (fields.grossPay?.conflict) {
    notices.push({
      level: "blocking", code: "gross-pay-conflict",
      message: "Palkkalaskelmasta löytyi useita eri kauden bruttoarvoja. Valitse oikea arvo ennen tallennusta.",
      fields: ["grossPay"]
    });
  }

  if (fields.ytdTaxableIncome?.conflict) {
    notices.push({
      level: "blocking", code: "ytd-taxable-conflict",
      message: "Palkkalaskelmasta löytyi useita eri vuoden kertymän arvoja. Valitse oikea arvo ennen tallennusta.",
      fields: ["ytdTaxableIncome"]
    });
  }

  if (fields.netPay?.conflict) {
    notices.push({
      level: "blocking", code: "net-pay-conflict",
      message: "Palkkalaskelmasta löytyi useita eri nettoarvoja. Valitse oikea arvo ennen tallennusta.",
      fields: ["netPay"]
    });
  }

  if (v("payPeriodStart") != null && v("payPeriodEnd") != null && v("payPeriodStart") > v("payPeriodEnd")) {
    notices.push({
      level: "blocking", code: "pay-period-reversed",
      message: "Palkkakauden loppupäivä on ennen alkupäivää — tarkista kausi.",
      fields: ["payPeriodStart", "payPeriodEnd"]
    });
  }

  if (v("grossPay") != null && v("netPay") != null && v("grossPay") >= 0 && v("netPay") > v("grossPay")) {
    notices.push({
      level: "blocking", code: "net-greater-than-gross",
      message: "Nettopalkka on bruttopalkkaa suurempi — tarkista tulkinta.",
      fields: ["grossPay", "netPay"]
    });
  }

  if (v("taxLimit") != null && v("ytdTaxableIncome") != null && v("taxCardAccumulatedIncome") == null) {
    notices.push({
      level: "notice", code: "tax-card-accumulation-missing",
      message: "Tuloraja löytyi, mutta verokortin omaa kertymää ei löytynyt. Tulorajaa ei verrata koko vuoden tuloon.",
      fields: ["taxCardAccumulatedIncome", "taxLimit", "ytdTaxableIncome"]
    });
  }

  if (
    v("taxCardAccumulatedIncome") != null &&
    v("grossPay") != null &&
    v("ytdTaxableIncome") != null &&
    v("ytdTaxableIncome") > v("grossPay") * 2 &&
    v("taxCardAccumulatedIncome") < v("grossPay") * 0.5
  ) {
    notices.push({
      level: "blocking", code: "tax-card-accumulation-suspiciously-low",
      message: "Verokortin kertymäksi löytyi poikkeuksellisen pieni arvo suhteessa tämän jakson palkkaan. Tarkista kertymä ennen kuin sitä käytetään tulorajan seurantaan.",
      fields: ["taxCardAccumulatedIncome"]
    });
  }

  if (v("overtimeHours") != null && v("overtimeHours") > 100) {
    notices.push({
      level: "blocking", code: "overtime-unusually-high",
      message: "Ylityötunteja löytyi yli 100 h yhdeltä jaksolta — tarkista tulkinta.",
      fields: ["overtime100DailyHours", "overtime50WeeklyHours", "overtime100WeeklyHours", "overtimeHours"]
    });
  } else if (v("overtimeHours") != null && v("overtimeHours") > 80) {
    notices.push({
      level: "notice", code: "overtime-high",
      message: "Ylityötunteja löytyi yli 80 h yhdeltä jaksolta. Arvo tallennettiin, mutta se kannattaa huomioida poikkeavana jaksona.",
      fields: ["overtimeHours"]
    });
  }

  if (v("taxCardAccumulatedIncome") != null && v("taxLimit") != null && v("taxCardAccumulatedIncome") > v("taxLimit") * 1.5) {
    notices.push({
      level: "notice", code: "tax-card-accumulation-high",
      message: "Verokortin kertymä on selvästi tulorajaa suurempi. Tämä voi liittyä verokortin vaihtumiseen tai palkkalaskelman esitystapaan.",
      fields: ["taxCardAccumulatedIncome", "taxLimit"]
    });
  }

  return notices;
}

export function plainRecord(parsed) {
  const out = {
    documentType: parsed.documentType,
    parserVersion: parsed.parserVersion,
    sourceProfile: parsed.sourceProfile,
    overallConfidence: parsed.overallConfidence,
    warnings: parsed.notices?.map(n => n.message) ?? parsed.warnings ?? [],
    payLines: parsed.payLines ?? []
  };
  for (const [key, meta] of Object.entries(parsed.fields)) out[key] = meta.value;
  return out;
}
