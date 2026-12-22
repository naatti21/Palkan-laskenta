// Reads a payslip from the positions of its text, so that table columns and
// "label above value" boxes keep their meaning. It knows Finnish, Swedish and
// English wording. It never decides alone that an amount is right: a value gets
// a confidence that allows saving only when gross, deductions and the paid
// amount add up to the cent. Everything else goes to the user for review.

const MONEY = String.raw`(?:\d{1,3}(?: \d{3})+|\d+),\d{2}(?!\d)`;
const TOKEN_RE = new RegExp(
  String.raw`(?<date>(?<![\d.])\d{1,2}\.\d{1,2}\.\d{4}(?!\d))` +
  String.raw`|(?<percent>(?<![\d,])\d+(?:,\d+)?\s*%)` +
  String.raw`|(?<money>(?<![\d,.])(?:[-+]\s?)?${MONEY})`, "g");
const VERIFIED = 0.96;
const UNVERIFIED = 0.85;
// Only for floating point noise: a difference of one cent must not pass.
const TOLERANCE = 0.005;

// ---------------------------------------------------------------- text cleanup

function decimalStyle(text) {
  const comma = (text.match(/(?<![\d.,])(?:\d{1,3}(?:[ .\u00A0\u202F]\d{3})+|\d+),\d{2}(?![\d.,]*\d)/g) || []).length;
  const dot = (text.match(/(?<![\d.,])(?:\d{1,3}(?:[ ,]\d{3})+|\d+)\.\d{2}(?![\d.,-]*\d|\.)/g) || []).length;
  return dot > comma * 3 && dot >= 3 ? "dot" : "comma";
}

function validDayMonth(day, month) {
  return Number(day) >= 1 && Number(day) <= 31 && Number(month) >= 1 && Number(month) <= 12;
}

// Turns the number and date spellings of different payroll systems into the one
// the rest of the app reads: 1 234,56 and d.m.yyyy.
export function normalizePayslipText(input, style = decimalStyle(String(input || ""))) {
  let text = String(input || "")
    .replace(/[\u00A0\u2007\u2009\u202F]/g, " ")
    .replace(/\u2212/g, "-")
    .replace(/[\u2010\u2011]/g, "-");

  text = text
    .replace(/(?<![\d-])(20\d{2})-(\d{2})-(\d{2})(?![\d-])/g, (all, y, m, d) => validDayMonth(d, m) ? `${Number(d)}.${Number(m)}.${y}` : all)
    // 5/6/2026 can be May or June, so only an unambiguous day is converted.
    .replace(/(?<![\d/])(\d{1,2})\/(\d{1,2})\/(20\d{2})(?![\d/])/g, (all, d, m, y) => Number(d) > 12 && validDayMonth(d, m) ? `${d}.${m}.${y}` : all)
    .replace(/(?<![\d.,])(\d{1,2})\.(\d{1,2})\.(\d{2})(?![\d.,])/g, (all, d, m, y) => validDayMonth(d, m) ? `${d}.${m}.20${y}` : all)
    .replace(/(?<![\d.])(\d{1,2})\.(?:(\d{1,2})\.)?\s*([-–—])\s*(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/g,
      (all, d1, m1, dash, d2, m2, y) => {
        const month = m1 ?? m2;
        if (!validDayMonth(d1, month) || !validDayMonth(d2, m2)) return all;
        const year = Number(month) > Number(m2) ? Number(y) - 1 : y;
        return `${d1}.${month}.${year} ${dash} ${d2}.${m2}.${y}`;
      });

  if (style === "dot") {
    text = text.replace(/(?<![\d.,])(\d{1,3}(?:[ ,]\d{3})+|\d+)\.(\d{2})(?![\d]|\.\d)/g,
      (all, whole, cents) => `${whole.replace(/,/g, " ")},${cents}`);
  } else {
    text = text.replace(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+),(\d{2})(?!\d)/g,
      (all, whole, cents) => `${whole.replace(/\./g, " ")},${cents}`);
  }
  // Some systems print the sign after the amount: 221,82-
  return text
    .replace(/(?<![\d,.-])((?:\d{1,3}(?: \d{3})+|\d+),\d{2})-(?!\s*\d)/g, "-$1")
    .replace(/(^|\s)–(?=(?:\d{1,3}(?: \d{3})+|\d+),\d{2}(?!\d))/g, "$1-");
}

// ------------------------------------------------------------ rows from pdf.js

function joinsWithoutSpace(left, right, gap, size) {
  if (gap > size * 0.12) return false;
  return /[\d.,-]$/.test(left) && /^[\d.,-]/.test(right) || /\p{L}$/u.test(left) && /^\p{L}/u.test(right);
}

// Groups pdf.js text items into rows and cells. A cell is text that belongs
// together; a wider gap starts a new cell.
export function itemsToRows(items) {
  const parts = [];
  for (const item of items || []) {
    if (!item?.str?.trim()) continue;
    const [a = 0, b = 0, , , x = 0, y = 0] = item.transform || [];
    const size = Math.hypot(a, b) || item.height || 10;
    const lead = item.str.length - item.str.trimStart().length;
    const width = item.width || 0;
    const perChar = width / item.str.length;
    const text = item.str.trim();
    parts.push({ x0: x + lead * perChar, x1: x + (lead + text.length) * perChar, y, size, text });
  }
  parts.sort((p, q) => q.y - p.y);

  const rows = [];
  for (const part of parts) {
    const row = rows.at(-1);
    // Compare with the first baseline of the row: a chain of small steps must
    // not glue two printed rows together.
    if (row && row.y - part.y <= Math.max(2, Math.min(part.size, row.size) * 0.35)) {
      row.parts.push(part);
      row.size = Math.max(row.size, part.size);
    } else rows.push({ y: part.y, size: part.size, parts: [part] });
  }

  return rows.map(row => {
    row.parts.sort((p, q) => p.x0 - q.x0);
    const cells = [];
    for (const part of row.parts) {
      const cell = cells.at(-1);
      const gap = cell ? part.x0 - cell.x1 : Infinity;
      const numeric = cell && /[\d,-]$/.test(cell.text) && /^[\d-]/.test(part.text);
      if (cell && gap <= row.size * (numeric ? 0.45 : 0.8)) {
        cell.text += (joinsWithoutSpace(cell.text, part.text, gap, row.size) ? "" : " ") + part.text;
        cell.x1 = Math.max(cell.x1, part.x1);
      } else cells.push({ x0: part.x0, x1: part.x1, text: part.text });
    }
    return { y: row.y, size: row.size, cells };
  });
}

export function buildLayout(pagesOfItems) {
  const pages = pagesOfItems.map(itemsToRows);
  const raw = pages.map(rows => rows.map(row => row.cells.map(cell => cell.text).join(" ")).join("\n")).join("\n\n");
  const style = decimalStyle(raw);
  for (const rows of pages) for (const row of rows) for (const cell of row.cells) {
    cell.text = normalizePayslipText(cell.text, style);
  }
  const text = pages
    .map(rows => rows.map(row => normalizePayslipText(row.cells.map(cell => cell.text).join(" "), "comma")).join("\n"))
    .join("\n\n");
  return { pages, text };
}

// ------------------------------------------------------------------ vocabulary

const total = "(?: (?:yhteensä|yht|summa|totalt|sammanlagt|total))?";
const FIELD_LABELS = [
  ["taxable", `(?:ennakonpidätyksen|ennakonpid|enn ?pid|ennakkoperinnän) ?(?:alainen|alaiset|al) (?:palkka|palkat|rahapalkka|ansiot?|tulot?|tul)${total}`],
  ["taxable", `(?:veronalainen|veronalaiset|veronal|veron alainen|veron alaiset|ver al) (?:bruttopalkka|palkka|palkat|palkkatulo|ansiot?|ans|tulot?|tul)${total}`],
  ["taxable", `(?:skattepliktig|skattepliktiga|beskattningsbar|beskattningsbara) (?:lön|löner|inkomst|inkomster)${total}`],
  ["taxable", `(?:total )?(?:taxable (?:gross|income|pay|salary|earnings)|(?:salary|income|pay) subject to (?:withholding|tax)(?: tax)?)${total}`],
  ["gross", `brutto(?:palkka|palkat|ansiot?|tulot?|lön|löner|inkomst)?${total}`],
  ["gross", "(?:palkka|palkat|ansiot|tulot|palkka ja lisät) (?:yhteensä|yht)|palkka kaudelta|(?:lön|löner) (?:totalt|sammanlagt)"],
  ["gross", `(?:total )?gross(?: (?:pay|salary|wages?|earnings|income))?${total}|total (?:pay|earnings|salary)`],
  ["cash", `rahapalkka${total}|käteispalkka|kontantlön|penninglön|penningslön|(?:salary|wages?|pay) in (?:money|cash)|cash (?:salary|pay|wages?)`],
  ["paid", "(?:nettopalkka |netto )?(?:maksetaan|maksettava|maksettu|tilille maksetaan|pankkiin maksetaan)(?: (?:tilille|pankkiin|palkka|nettopalkka|netto|yhteensä|yht|määrä|summa|sinulle|palkansaajalle))*"],
  ["paid", "käteen (?:maksettava|maksetaan|jäävä|jää)(?: (?:palkka|osuus|määrä|yhteensä))*|palkka tilille"],
  ["paid", "(?:nettolön )?(?:betalas|utbetalas|att betala|att utbetala|till utbetalning|utbetald lön|utbetalt)(?: (?:till|på) (?:bank)?kontot?)?(?: totalt)?"],
  ["paid", "(?:net )?(?:amount |total |salary )?(?:to be paid|paid to (?:bank )?account|payable)|amount paid|net payment|take home pay"],
  ["net", `netto(?:palkka|ansio|tulo|lön)?${total}|net (?:pay|salary|wages?|income|earnings|wage or salary)`],
  ["withholding", `(?:ennakonpidätys|ennakonpid|enn ?pid|ennakkovero|vero|verot|pidätetty ennakonpidätys)(?: (?:palkasta|perusprosentilla|lisäprosentilla))?${total}`],
  ["withholding", `(?:förskottsinnehållning|innehållen skatt|skatt|skatter)${total}`],
  ["withholding", `(?:withholding(?: tax)?|tax(?:es)?(?: withheld| withholding| deducted)?|income tax)${total}`],
  ["pension", "(?:työntekijän |palkansaajan |tt )?(?:(?:työ)?eläke(?:vakuutus|vak)?(?: ?maksu)?|tyel|juel|kuel)(?: ?maksu)?(?: (?:tyel|juel|tt))?"],
  ["pension", "(?:arbetstagarens |löntagarens )?(?:arbets)?pensions?(?:försäkrings)?(?:avgift|premie)(?: apl)?"],
  ["pension", "(?:employees? |employee s )?(?:earnings related )?pension(?: insurance)?(?: contribution| payment)?"],
  ["unemployment", "(?:työntekijän |palkansaajan )?(?:työttömyysvakuutus|työttömyysvak|tyött? ?vak)(?: ?maksu)?|tvm|tt vakuutusmaksu"],
  ["unemployment", "(?:arbetstagarens |löntagarens )?arbetslöshetsförsäkrings?(?:avgift|premie)?"],
  ["unemployment", "(?:employees? |employee s )?unemployment(?: insurance)?(?: contribution| payment)?"],
  ["union", "(?:ay|ammattiliiton|ammattiyhdistyksen|ammattiyhdistys|liiton)[ -]?(?:jäsen)?maksu|jäsenmaksut?|medlemsavgift|fackföreningsavgift|(?:trade )?union (?:membership )?fees?"],
  ["other", "sairauskassa(?: ?maksu)?|ulosotto|palkkaennakko|lounas(?:vähennys|pidätys)|utmätning|löneförskott|distraint|salary advance"],
  ["deductions", `(?:muut )?(?:vähennykset|pidätykset)${total}|väh yht|(?:övriga )?avdrag${total}|(?:total |other )?deductions${total}`],
  ["benefit", `luontois(?:etu|edut)${total}|(?:puhelin|asunto|auto|ravinto|lounas|polkupyörä|liikunta|työsuhde)etu|naturaförmån(?:er)?|(?:telefon|bostads|bil|kost|lunch)förmån|(?:fringe )?benefits?(?: in kind)?|(?:phone|housing|car|meal|lunch) benefit`],
  ["allowance", "(?:verovapaa |verovapaat )?(?:kilometrikorvaus|km korvaus|päivärahat?|osapäiväraha|kokopäiväraha|kulukorvaus|kulukorvaukset|matkakulut|matkakorvaukset)|kilometerersättning|dagtraktamente|mileage allowance|(?:daily|per diem) allowance|travel expenses"],
  ["payDate", "(?:palkan)?maksu ?(?:päivä|pvm|pv)|palkka(?:päivä| maksettu)|(?:löne)?(?:ut)?betalnings(?:dag|datum)|löneutbetalningsdag|lönedag|(?:salary )?(?:payment|pay) date|date of payment|pay ?day|paid on"],
  ["period", "palkka(?:kausi|jakso)|palkan(?:maksu|laskenta)(?:kausi|jakso)|maksukausi|ansaintakausi|kausi|jakso|ajalta|ajanjakso|(?:löne|avlönings|betalnings)?period|(?:pay|salary|payroll|wage|payment) period"]
].map(([key, source]) => [key, new RegExp(`^(?:${source})$`)]);

const SCOPE_WORDS = [
  ["previous", /^(?:edellinen vuosi|edelliseltä vuodelta|ed vuosi|föregående år|previous year)$/],
  ["ytd", /^(?:kertymät?|kertymä vuoden alusta|kertymät vuoden alusta|kertymätiedot|vuosikertymät?|vuoden alusta|v alusta|vuosi|vuoden tiedot|kumulatiivinen|kumulatiiviset|från årets början|från början av året|ackumulerat|året|year to date|ytd|cumulative|from the beginning of the year)$/],
  ["period", /^(?:palkkakausi|palkkajakso|kausi|jakso|tämä kausi|kaudelta|kauden tiedot|kertymä palkkakaudelta|kuukausi|kk|euro|eur|euroa|€|yhteensä|summa|maks\/pid|löneperiod|period|belopp|pay period|period amount|this period|current|current period|amount)$/],
  ["other", /^(?:määrä|yksiköt|kerroin|[aáà][- ']?hinta|hinta|tunnit|tuntia|h|kpl|%|€\/h|aika\/määrä|antal|pris|[aá][- ]pris|timmar|quantity|qty|hours|unit price|rate|price)$/]
];
const SCOPE_AFFIX = [
  ["previous", / (?:edellinen vuosi|edelliseltä vuodelta|ed vuosi|föregående år|previous year)$/],
  ["ytd", /(?: (?:kertymä )?(?:vuoden alusta|v alusta)| kertymä| kumulatiivinen| från årets början| year to date| ytd)$|^(?:vuoden alusta|kumulatiivinen|kertynyt|ytd) /],
  ["period", / (?:palkkakaudelta|kaudelta|\/ ?kausi|\/ ?kk|tällä kaudella)$/]
];

function normalizeLabel(text) {
  return String(text)
    .toLocaleLowerCase("fi-FI")
    .replace(/[´`’]/g, "'")
    .replace(/[.:*()"_]+/g, " ")
    .replace(/^\s*(?:\d{4}\s*-\s*\d{4}|\d{2,6})\s+/, "")
    .replace(/\s*(?:€|\beur|\be)\s*$/, " ")
    .replace(/(\p{L})-(?=\p{L})/gu, "$1 ")
    .replace(/\s+/g, " ")
    .replace(/^[-–\s]+|[-–\s]+$/g, "");
}

function readLabel(text) {
  const label = normalizeLabel(text);
  if (!label) return null;
  const match = value => FIELD_LABELS.find(([, re]) => re.test(value))?.[0] ?? null;
  const direct = match(label);
  if (direct) return { key: direct, scope: null };
  for (const [scope, re] of SCOPE_AFFIX) {
    if (!re.test(label)) continue;
    const key = match(label.replace(re, "").trim());
    if (key) return { key, scope };
  }
  return null;
}

function readScope(text) {
  const raw = String(text).trim().toLocaleLowerCase("fi-FI");
  const label = normalizeLabel(text) || raw;
  if (/^20\d{2}$/.test(raw)) return `year:${raw}`;
  return SCOPE_WORDS.find(([, re]) => re.test(label) || re.test(raw))?.[0] ?? null;
}

// -------------------------------------------------------------------- reading

function toNumber(text) {
  return Number(text.replace(/\s/g, "").replace(",", ".").replace("+", ""));
}

function toIso(text) {
  const [d, m, y] = text.split(".").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

function rowSegments(row) {
  const segments = [];
  for (const cell of row.cells) {
    const perChar = (cell.x1 - cell.x0) / Math.max(1, cell.text.length);
    const push = (type, from, to, value = null) => {
      const text = cell.text.slice(from, to);
      const lead = text.length - text.trimStart().length;
      if (!text.trim()) return;
      // Separators and currency marks carry no meaning of their own.
      if (type === "text" && /^[\s\-–—:.€()*|/]*$|^\s*(?:eur|e)\s*$/i.test(text) && !/^\s*€\s*$/.test(cell.text)) return;
      segments.push({ type, text: text.trim(), value,
        x0: cell.x0 + (from + lead) * perChar, x1: cell.x0 + (from + text.trimEnd().length) * perChar });
    };
    let at = 0;
    for (const match of cell.text.matchAll(TOKEN_RE)) {
      push("text", at, match.index);
      const end = match.index + match[0].length;
      if (match.groups.date) push("date", match.index, end, toIso(match[0]));
      else if (match.groups.percent) push("percent", match.index, end);
      else push("money", match.index, end, toNumber(match[0]));
      at = end;
    }
    push("text", at, cell.text.length);
  }
  for (const segment of segments) {
    if (segment.type !== "text") continue;
    segment.label = readLabel(segment.text);
    segment.scope = readScope(segment.text);
  }
  return segments;
}

const near = (a, b, limit) => Math.abs(a - b) <= limit;

function columnFor(segment, columns) {
  const scored = columns
    .map(column => ({
      column,
      overlap: Math.min(segment.x1, column.x1) - Math.max(segment.x0, column.x0),
      distance: Math.min(Math.abs(segment.x1 - column.x1), Math.abs(segment.x0 - column.x0),
        Math.abs((segment.x0 + segment.x1) / 2 - (column.x0 + column.x1) / 2))
    }))
    .filter(item => item.overlap > 0 || item.distance <= 12)
    .sort((a, b) => a.distance - b.distance || b.overlap - a.overlap);
  return scored[0]?.column ?? null;
}

// A certificate table has period columns such as "01.01.26-" above "31.08.26".
function dateRangeColumns(row, next) {
  const starts = row.filter(s => s.type === "date");
  const ends = next?.filter(s => s.type === "date") ?? [];
  if (starts.length < 2 || starts.length !== ends.length) return null;
  if (!starts.every((s, i) => near(s.x0, ends[i].x0, 14) || near(s.x1, ends[i].x1, 14))) return null;
  if (!starts.every((s, i) => s.value && ends[i].value && s.value <= ends[i].value)) return null;
  return starts.map((s, i) => ({ x0: Math.min(s.x0, ends[i].x0), x1: Math.max(s.x1, ends[i].x1), range: [s.value, ends[i].value] }));
}

// One row can show quantity × price = amount, or percent × base = amount.
function productAmount(values) {
  const amount = Math.abs(values.at(-1));
  const [a, b] = values.slice(-3, -1).map(Math.abs);
  if (b == null) return null;
  return near(a * b, amount, 0.06) || near(a * b / 100, amount, 0.06) ? values.at(-1) : null;
}

function valueBelow(rows, index, segments, label, type) {
  const next = segments[segments.indexOf(label) + 1];
  const limit = next ? next.x0 - 2 : Infinity;
  for (let i = index + 1; i <= index + 2 && i < rows.length; i++) {
    if (rows[index].y - rows[i].y > rows[index].size * 2.8) return [];
    const below = rows[i].segments;
    const found = below.filter(s => s.type === type && s.x1 > label.x0 - 8 && s.x0 < limit &&
      (near(s.x0, label.x0, 8) || near(s.x1, label.x1, 8) || Math.min(s.x1, label.x1) > Math.max(s.x0, label.x0)));
    // Text on the value row belongs to another box only when a heading stands
    // above it. Otherwise the row has its own label and the value is not ours.
    const own = below.filter(s => s.type === "text" && found.length && s.x0 < found[0].x0);
    if (own.some(s => s.label || !segments.some(h => near(h.x0, s.x0, 8)))) return [];
    if (found.length) return found;
    if (below.some(s => s.label)) return [];
  }
  return [];
}

function collect(layout) {
  const observations = [];
  const ambiguous = new Set();
  const dates = { payDate: new Set(), period: new Set(), detailPeriod: new Set() };
  const add = (key, scope, value, extra = {}) => observations.push({ key, scope: scope ?? "period", value, ...extra });

  for (const page of layout.pages) {
    const rows = page.map(row => ({ ...row, segments: rowSegments(row) }));
    let columns = null;
    let section = null;

    rows.forEach((row, index) => {
      const { segments } = row;
      const labels = segments.filter(s => s.label);
      const amounts = segments.filter(s => s.type === "money");
      const amountLabels = labels.filter(s => !["payDate", "period"].includes(s.label.key));

      const ranges = dateRangeColumns(segments, rows[index + 1]?.segments);
      if (ranges) { columns = ranges; section = null; return; }

      if (!amounts.length && !amountLabels.length && !segments.some(s => s.type === "date")) {
        const scoped = segments.filter(s => s.scope);
        const isHeader = scoped.length >= 2 || scoped.some(s => s.scope !== "other") && segments[0].x0 > 200;
        if (isHeader) {
          columns = scoped.map(s => ({ x0: s.x0, x1: s.x1, scope: s.scope }));
          section = null;
        } else if (scoped.length === 1 && segments[0] === scoped[0]) {
          section = scoped[0].scope === "other" ? null : scoped[0].scope;
          columns = null;
        }
      }

      const rowScope = segments[0]?.scope && !segments[0].label && amountLabels.length ? segments[0].scope : null;

      for (const label of labels) {
        const { key, scope } = label.label;
        const at = segments.indexOf(label);
        const rest = segments.slice(at + 1);
        const stop = rest.findIndex(s => s.type === "text");
        const inline = stop < 0 ? rest : rest.slice(0, stop);

        if (key === "payDate" || key === "period") {
          let found = inline.filter(s => s.type === "date");
          if (!found.length && !inline.length) found = valueBelow(rows, index, segments, label, "date");
          if (key === "payDate" && found.length === 1 && found[0].value) dates.payDate.add(found[0].value);
          if (key === "period" && found.length === 2 && found.every(s => s.value)) {
            // "Ajalta" can also date one pay row, such as a holiday.
            const detail = /^(?:ajalta|ajanjakso)$/.test(normalizeLabel(label.text));
            dates[detail ? "detailPeriod" : "period"].add(found.map(s => s.value).join("|"));
          }
          continue;
        }

        const values = inline.filter(s => s.type === "money");
        if (!values.length) {
          const below = amounts.length ? [] : valueBelow(rows, index, segments, label, "money");
          if (below.length === 1) add(key, scope ?? rowScope ?? section, below[0].value);
          continue;
        }
        if (columns && !scope) {
          const placed = values.map(value => ({ value, column: columnFor(value, columns) }));
          const useful = placed.filter(p => p.column && p.column.scope !== "other");
          const used = new Set(useful.map(p => p.column));
          if (useful.length && used.size === useful.length) {
            for (const { value, column } of useful) add(key, column.scope ?? "range", value.value, { range: column.range });
            continue;
          }
          if (columns.some(column => column.scope !== "period" && column.scope !== "other")) {
            ambiguous.add(key);
            continue;
          }
        }
        if (values.length === 1) add(key, scope ?? section, values[0].value);
        else {
          const amount = productAmount(values.map(v => v.value));
          if (amount != null) add(key, scope ?? section, amount);
          else ambiguous.add(key);
        }
      }
    });
  }
  return { observations, dates, ambiguous };
}

const unique = values => [...new Map(values.map(value => [value.toFixed(2), value])).values()];

const sum = values => values.reduce((total, value) => total + value, 0);
const PARTS = ["withholding", "pension", "unemployment", "union", "other", "benefit", "allowance"];

// The same amount twice is either two separate rows or one row repeated in a
// summary. Returns every way to read the rows.
function readings(get) {
  let options = [{}];
  for (const key of PARTS) {
    const all = get(key).map(value => key === "allowance" ? value : Math.abs(value));
    const once = unique(all);
    options = options.flatMap(option => (once.length === all.length ? [all] : [all, once]).map(rows => ({ ...option, [key]: rows })));
  }
  return options;
}

// Finds whether everything printed leads from the gross amount to the paid
// amount: each deduction row, and the printed totals when there are any. A
// benefit in kind is taxed but not paid out, so it is taken off. A row this
// reader does not know leaves a difference and asks for a review. Returns the
// withholding rows of the period, or null when nothing is proven.
function findProof(get, gross, target) {
  const equal = (a, b) => near(a, b, TOLERANCE);
  const totals = unique(get("deductions").map(Math.abs));

  const proven = readings(get).filter(rows => {
    const paidBefore = gross - sum(rows.benefit) + sum(rows.allowance);
    const tax = sum(rows.withholding);
    const statutory = sum(rows.pension) + sum(rows.unemployment);
    const optional = sum(rows.union) + sum(rows.other);
    if (statutory) {
      const known = [tax + statutory + optional, statutory + optional, tax + statutory, statutory, optional];
      return rows.withholding.length > 0 && equal(paidBefore - tax - statutory - optional, target) &&
        totals.every(total => known.some(value => equal(value, total)));
    }
    // Only a total is printed, with or without the tax beside it.
    if (totals.length !== 1 || rows.withholding.length > 1) return false;
    const [total] = totals;
    return equal(paidBefore - total, target) && total >= tax + optional - TOLERANCE ||
      equal(paidBefore - tax - total, target) && total >= optional - TOLERANCE;
  });
  if (!proven.length || !proven.every(rows => equal(sum(rows.withholding), sum(proven[0].withholding)))) return null;
  return proven[0].withholding;
}

const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;

const TITLE_RE = /palkkalaskelma|palkkaerittely|ansioerittely|palkkatodistus|lönespecifikation|lönebesked|löneuträkning|pay ?slip|salary slip|(?:payroll|pay|salary) statement/i;

// Returns the fields this reader found. Each has a value, a confidence and the
// source shown to the user.
export function readLayout(layout) {
  const { observations, dates, ambiguous } = collect(layout);
  const payDates = [...dates.payDate];
  const payDate = payDates.length === 1 ? payDates[0] : null;

  // A column headed by a year is this year's total or an earlier one.
  for (const item of observations) {
    if (!item.scope.startsWith("year:")) continue;
    const year = item.scope.slice(5);
    item.scope = !payDate ? "range" : year === payDate.slice(0, 4) ? "ytd" : year < payDate.slice(0, 4) ? "previous" : "range";
  }

  // Certificate columns get their meaning from their dates.
  const rangePeriods = new Set();
  for (const item of observations) {
    if (!item.range) continue;
    const [start, end] = item.range;
    const year = (payDate ?? end).slice(0, 4);
    if (start === `${year}-01-01` && daysBetween(start, end) > 35) item.scope = "ytd";
    else if (start.endsWith("-01-01") && end.endsWith("-12-31") && end.slice(0, 4) < year) item.scope = "previous";
    else if (daysBetween(start, end) <= 35) { item.scope = "certificate"; rangePeriods.add(item.range.join("|")); }
    else item.scope = "range";
  }

  const scoped = scope => key => observations.filter(o => o.key === key && o.scope === scope).map(o => o.value);
  const period = scoped("period");
  const ytd = scoped("ytd");
  const single = values => { const all = unique(values); return all.length === 1 ? all[0] : null; };

  const periods = [...[dates.period, dates.detailPeriod, rangePeriods].find(set => set.size) ?? []];
  // Several periods mean several payslips, even when date and amounts match.
  const severalPeriods = periods.length > 1;
  const [periodStart, periodEnd] = periods.length === 1 ? periods[0].split("|") : [null, null];
  const periodOk = !severalPeriods && (!periodStart || periodStart <= periodEnd && daysBetween(periodStart, periodEnd) <= 45);

  const grossKey = ["taxable", "gross", "cash"].find(key => period(key).length) ?? null;
  const grossValues = grossKey ? unique(period(grossKey)) : [];
  const gross = single(grossValues);
  const netKey = ["paid", "net"].find(key => period(key).length) ?? null;
  const netValues = netKey ? unique(period(netKey)) : [];
  const net = single(netValues);
  // Money paid out alone does not tell the taxable amount.
  // A row that could not be read may hide a deduction, so nothing is proven.
  const unread = [...ambiguous].some(key => !["paid", "net"].includes(key));
  const proof = periodOk && !unread && grossKey !== "cash" && gross != null && net != null && gross >= net - Math.abs(period("allowance").reduce((a, b) => a + b, 0)) - TOLERANCE &&
    findProof(period, gross, net) || null;
  const verified = Boolean(proof);

  const ytdKey = ["taxable", grossKey, "gross", "cash"].find(key => key && ytd(key).length) ?? null;
  const ytdValue = ytdKey ? single(ytd(ytdKey)) : null;
  // Later in the year an equal amount can also mean that a table was misread.
  const firstOfYear = Math.abs((ytdValue ?? 0) - (gross ?? 0)) <= TOLERANCE;
  const ytdSafe = verified && (ytdKey === "taxable" || ytdKey === grossKey && ytdKey !== "cash") &&
    ytdValue >= gross - TOLERANCE && (!firstOfYear || payDate?.slice(5, 7) === "01");

  const payDateOk = periodOk && (!periodStart || daysBetween(periodStart, payDate) >= 0 && daysBetween(periodEnd, payDate) <= 100);

  const fields = {};
  const put = (key, value, confidence, source, extra = {}) => {
    if (value != null || extra.candidates) fields[key] = { value, confidence: value == null ? 0 : confidence, source, ...extra };
  };
  const checked = verified ? "summat täsmäävät" : "summia ei voitu tarkistaa";
  // Several pay dates mean several payslips in one file.
  if (payDates.length > 1) put("payDate", payDates[0], 0.5, "Tiedostossa on useita maksupäiviä");
  else if (severalPeriods) put("payDate", payDate, 0.5, "Tiedostossa on useita palkkakausia");
  else put("payDate", payDate, payDateOk ? 0.97 : UNVERIFIED, "Maksupäivä");
  put("payPeriodStart", periodStart, periodOk ? 0.97 : UNVERIFIED, "Palkkakausi");
  put("payPeriodEnd", periodEnd, periodOk ? 0.97 : UNVERIFIED, "Palkkakausi");
  const conflict = values => values.length > 1 ? { conflict: true, candidates: values } : {};
  put("grossPay", gross ?? grossValues[0], grossValues.length > 1 ? 0.5 : verified ? VERIFIED : UNVERIFIED, `Bruttopalkka, ${checked}`, { ...conflict(grossValues), weak: grossKey === "cash" });
  put("netPay", net ?? netValues[0], netValues.length > 1 ? 0.5 : verified ? VERIFIED : UNVERIFIED, `Maksettava palkka, ${checked}`, conflict(netValues));
  put("ytdTaxableIncome", ytdValue, ytdSafe ? VERIFIED : UNVERIFIED, ytdKey === "cash" ? "Rahapalkka vuoden alusta" : "Bruttopalkka vuoden alusta", { weak: ytdKey === "cash" });
  put("cashPay", single(period("cash")), UNVERIFIED, "Rahapalkka");
  const negative = value => value == null ? null : -Math.abs(value);
  put("withholdingPeriod", negative(proof?.length ? sum(proof) : single(period("withholding"))), proof?.length ? VERIFIED : UNVERIFIED, "Ennakonpidätys kaudelta");
  put("previousYearTaxableIncome", single(scoped("previous")("taxable")), UNVERIFIED, "Veronalainen ansio edelliseltä vuodelta");
  put("withholdingYtd", negative(single(ytd("withholding"))), UNVERIFIED, "Ennakonpidätys vuoden alusta");

  const seen = new Set(observations.map(o => o.key));
  const looksLikePayslip = TITLE_RE.test(layout.text) ||
    seen.has("withholding") && (seen.has("pension") || seen.has("unemployment")) && (seen.has("gross") || seen.has("taxable"));
  const signals = [...new Set(observations.map(o => `${o.scope}:${o.key}`))].sort().map(value => `layout:${value}`);
  // The line-based parser takes the first number after "Maksetaan". Tell it when
  // the row has several numbers whose meaning is open, or which are year totals.
  const netUnclear = netValues.length !== 1 && (ambiguous.has("paid") || ambiguous.has("net"));
  const yearNets = unique([...ytd("paid"), ...ytd("net"), ...scoped("previous")("paid")]);
  return { fields, verified, looksLikePayslip, signals, netUnclear, yearNets,
    // Rows proven to be parts of one period, so none of them is a year total.
    withholdingParts: proof ?? [] };
}
