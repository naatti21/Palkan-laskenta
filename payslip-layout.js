// Reads a payslip from the positions of its text, so that table columns and
// "label above value" boxes keep their meaning. It knows Finnish, Swedish and
// English wording. It never decides alone that an amount is right: a value gets
// a confidence that allows saving only when gross, deductions and the paid
// amount add up to the cent. Everything else goes to the user for review.

import { payAmong, proveAmounts, same, sum, unique, TOLERANCE } from "./payslip-proof.js";

const MONEY = String.raw`(?:\d{1,3}(?: \d{3})+|\d+),\d{2}(?!\d)`;
const TOKEN_RE = new RegExp(
  String.raw`(?<date>(?<![\d.])\d{1,2}\.\d{1,2}\.\d{4}(?!\d))` +
  String.raw`|(?<percent>(?<![\d,])\d+(?:,\d+)?\s*%)` +
  String.raw`|(?<money>(?<![\d,.])(?:[-+]\s?)?${MONEY})`, "g");
const VERIFIED = 0.96;
const UNVERIFIED = 0.85;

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
  // Some systems print the sign after the amount, 221,82-, or use brackets.
  return text
    .replace(/\(((?:\d{1,3}(?: \d{3})+|\d+),\d{2})\)/g, "-$1")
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
    const width = item.width || 0;
    const perChar = width / item.str.length;
    // An old printer writes the whole row as one text: dots or a run of spaces
    // stand between the name and the amount.
    for (const { 0: text, index } of item.str.replace(/[.…_·]{4,}/g, dots => " ".repeat(dots.length)).matchAll(/\S+(?:\s{1,2}\S+)*/g)) {
      parts.push({ x0: x + index * perChar, x1: x + (index + text.length) * perChar, y, size, text });
    }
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
      // Every character of a typewriter font is 0,6 wide, and so is the space in "3 120,00".
      const typed = p => near((p.x1 - p.x0) / p.text.length, p.size * 0.6, p.size * 0.01);
      if (cell && gap > 0 && gap <= part.size * 0.65 && typed(part) && typed(cell.parts.at(-1)) && /(?:^|\s)[-+]?\d{1,3}(?: \d{3})*$/.test(cell.text) && /^\d{3}(?:[ ,.]|$)/.test(part.text)) {
        cell.text += " " + part.text;
        cell.x1 = part.x1;
        cell.parts.push(part);
        continue;
      }
      const numeric = cell && /[\d,-]$/.test(cell.text) && /^[\d-]/.test(part.text);
      if (cell && gap <= row.size * (numeric ? 0.45 : 0.8)) {
        cell.text += (joinsWithoutSpace(cell.text, part.text, gap, row.size) ? "" : " ") + part.text;
        cell.x1 = Math.max(cell.x1, part.x1);
        cell.parts.push(part);
      } else cells.push({ x0: part.x0, x1: part.x1, text: part.text, parts: [part] });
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
  ["taxable", "ep n alainen (?:palkka|tulo|ansio)"],
  ["taxable", `(?:veronalainen|veronalaiset|veronal|veron alainen|veron alaiset|ver al) (?:bruttopalkka|palkka|palkat|palkkatulo|ansiot?|ans|tulot?|tul)${total}`],
  ["taxable", `(?:skattepliktig|skattepliktiga|beskattningsbar|beskattningsbara) (?:brutto)?(?:lön|löner|inkomst|inkomster)${total}`],
  ["taxable", `(?:total )?(?:taxable (?:gross(?: pay)?|income|pay|salary|earnings)|(?:salary|income|pay) subject to (?:withholding|tax)(?: tax)?)${total}`],
  ["gross", `brutto(?:palkka|palkat|ansiot?|tulot?|lön|löner|inkomst)?${total}`],
  ["gross", "(?:palkka|palkat|ansiot|tulot|palkka ja lisät) (?:yhteensä|yht)|palkka kaudelta|(?:lön|löner) (?:totalt|sammanlagt)"],
  ["gross", `(?:total )?gross(?: (?:pay|salary|wages?|earnings|income))?${total}|total (?:pay|earnings|salary)`],
  ["cash", `rahapalkka${total}|käteispalkka|kontant ?lön|penninglön|penningslön|(?:salary|wages?|pay) in (?:money|cash)|cash (?:salary|pay|wages?|earnings)`],
  ["paid", "(?:nettopalkka |netto )?(?:palkansaajalle )?(?:maksetaan|maksettava|maksettu|tilille maksetaan|pankkiin maksetaan)(?: (?:tilille|pankkiin|palkka|nettopalkka|netto|yhteensä|yht|määrä|summa|sinulle|palkansaajalle|rahana|euroa?))*"],
  ["paid", "netto(?:palkka|ansio)? (?:tilille|pankkiin)"],
  ["paid", "käteen (?:maksettava|maksetaan|jäävä|jää)(?: (?:palkka|osuus|määrä|yhteensä))*|palkka tilille"],
  ["paid", "(?:nettolön )?(?:betalas|utbetalas|att betala|att utbetala|till utbetalning|utbetald lön|utbetalt)(?: (?:till|på) (?:bank)?kontot?)?(?: totalt)?"],
  ["paid", "(?:net )?(?:amount |total |salary )?(?:to be paid|paid to (?:bank )?account|payable)|amount paid|net payment|take home pay"],
  ["net", `netto(?:palkka|ansio|tulo|lön)?${total}|net (?:pay|salary|wages?|income|earnings|wage or salary)`],
  ["withholding", `(?:ennakonpidätys|ennakonpid|enn ?pid|ennakkovero|vero|verot|pidätetty (?:ennakonpidätys|vero)|lisävero|lisäpidätys)(?: (?:palkasta|perusprosentilla|lisäprosentilla|perusosa|lisäosa|lisäpidätys|oikaisu|korjaus|palautus))?${total}|ennakonpidätyksen (?:oikaisu|korjaus|palautus)`],
  ["withholding", `(?:förskottsinnehållning|innehållen skatt|skatt|skatter)(?: (?:korrigering|rättelse|återbäring|tillägg|tilläggsprocent|grundprocent))?${total}`],
  ["withholding", `(?:withholding(?: tax)?|tax(?:es)?(?: withheld| withholding| deducted)?|income tax)(?: (?:correction|adjustment|refund|extra|additional))?${total}`],
  ["pension", "(?:työntekijän |palkansaajan |tt )?(?:(?:työ)?eläke(?:vakuutus|vak)?(?: ?maksut?)?|eläkem|tyel|juel|kuel)(?: ?maksut?)?(?: (?:tyel|juel|tt|elo|varma|ilmarinen|veritas|keva|työntekijän?|työntekijän osuus))?"],
  ["pension", "(?:arbetstagarens |löntagarens )?(?:arbets)?pensions?(?:försäkrings)?(?:avgift|premie)(?: apl)?"],
  ["pension", "(?:employees? |employee s )?(?:earnings related )?pension(?: insurance)?(?: contribution| payment)?"],
  ["unemployment", "(?:työntekijän |palkansaajan )?(?:työttömyysvakuutus|työttömyysvak|tyött? ?vak|tvr)(?: ?maksut?)?(?: työntekijän?(?: osuus)?)?|tvm|tt vakuutusmaksu"],
  ["unemployment", "(?:arbetstagarens |löntagarens )?arbetslöshetsförsäkrings?(?:avgift|premie)?"],
  ["unemployment", "(?:employees? |employee s )?unemployment(?: insurance)?(?: contribution| payment)?"],
  ["union", "(?:ay|ammattiliiton|ammattiyhdistyksen|ammattiyhdistys|liitto|liiton)[ -]?(?:jäsen)?maksut?|jäsenmaksut?|medlemsavgift|fackföreningsavgift|(?:trade )?union (?:membership )?fees?"],
  ["other", "sairauskassa(?: ?maksu)?|ulosotto(?:pidätys)?|ulosmittaus|palkkaennakko|lounas(?:vähennys|pidätys)|utmätning|löneförskott|distraint|salary advance"],
  ["deductions", `(?:muut )?(?:vähennykset|pidätykset)${total}|väh yht|vähennettävät erät|(?:övriga )?avdrag${total}|(?:total |other )?deductions${total}`],
  ["benefits", `luontois(?:etu|edut)${total}|naturaförmån(?:er)?${total}|(?:fringe |taxable )?benefits(?: in kind)?${total}`],
  ["benefit", `(?:vapaa )?(?:matkapuhelin|puhelin|asunto|auto|ravinto|lounas|polkupyörä|liikunta|työsuhde)etu(?: vapaa)?|(?:telefon|bostads|bil|kost|lunch)förmån|(?:fringe )?benefit(?: in kind)?|(?:phone|housing|car|meal|lunch) benefit`],
  ["allowances", `(?:verottomat|verovapaat) (?:kulu)?korvaukset${total}|skattefria ersättningar${total}|tax free (?:reimbursements|allowances)${total}`],
  ["allowance", "(?:verovapaa |verovapaat |veroton |verottomat )?(?:kilometrikorvaus|kilometrikorvaukset|km korvaus|päivärahat?|osapäiväraha|kokopäiväraha|kulukorvaus|kulukorvaukset|matkakulut|matkakorvaukset)|kilometerersättning|dagtraktamente|mileage (?:allowance|reimbursement)|(?:daily|per diem) allowance|travel expenses"],
  ["payDate", "(?:palkan)?maksu ?(?:päivä|pvm|pv)|palkka(?:päivä| maksettu)|(?:löne)?(?:ut)?betalnings(?:dag|datum)|löneutbetalningsdag|lönedag|(?:salary )?(?:payment|pay) date|date of payment|pay ?day|paid on"],
  ["period", "palkka(?:kausi|jakso)|palkan(?:maksu|laskenta)(?:kausi|jakso)|maksukausi|ansainta(?:kausi|jakso)|kausi|jakso|ajalta|ajanjakso|(?:löne|avlönings|betalnings)?period|(?:pay|salary|payroll|wage|payment) period"]
].map(([key, source]) => [key, new RegExp(`^(?:${source})$`)]);

const SCOPE_WORDS = [
  ["previous", /^(?:edellinen vuosi|(?:kertymät? )?edelliseltä vuodelta|ed vuosi|föregående år|previous year)$/],
  ["ytd", /^(?:kertymät? vuoden alusta|kertymätiedot vuoden alusta|vuosikertymät?|vuoden alusta|v alusta|vuosi|vuoden (?:tiedot|yhteenveto)|från årets början|från början av året|året|year to date|ytd|from the beginning of the year)$/],
  // A running total whose first day is not told: it can start from January, from
  // a new tax card or from the holiday year.
  ["running", /^(?:kertymät?|kertymätiedot|kumulatiivinen|kumulatiiviset|ackumulerat|cumulative|(?:kertymä|kertynyt|kumul).* alkaen|lomavuoden alusta)$/],
  ["period", /^(?:palkkakausi|palkkajaksolla|palkkakaudella|palkkakaudelta|lisätiedot palkkakaudesta|summa \(?eur\)?|summa eur|palkkajakso|kausi|jakso|tämä kausi|kaudelta|kauden (?:tiedot|yhteenveto)|kertymä palkkakaudelta|kuukausi|kk|euro|eur|euroa|€|yhteensä|summa|maks\/pid|löneperiod|period|belopp|pay period|period amount|this period|current|current period|amount)$/],
  ["other", /^(?:määrä|yksiköt|kerroin|[aáà][- ']?hinta|hinta|tunnit|tuntia|h|kpl|%|€\/h|aika\/määrä|antal|pris|[aá][- ]pris|timmar|quantity|qty|hours|unit price|rate|price)$/]
];
const SCOPE_AFFIX = [
  ["previous", / (?:edellinen vuosi|edelliseltä vuodelta|ed vuosi|föregående år|previous year)$/],
  ["ytd", /^(?:kertymät? )?0?1 0?1(?: 20\d{2})? (?:alkaen|lähtien) /],
  ["ytd", /(?: (?:kertymä )?(?:vuoden alusta|v alusta)| från årets början| hittills i år| year to date| ytd)$|^(?:vuoden alusta|ytd) /],
  ["running", / (?:kertymä|kumulatiivinen)$|^(?:kumulatiivinen|kertynyt) /],
  ["period", / (?:palkkakaudelta|kaudelta|\/ ?kausi|\/ ?kk|tällä kaudella)$/]
];

function normalizeLabel(text) {
  return String(text)
    .toLocaleLowerCase("fi-FI")
    .replace(/[´`’]/g, "'")
    .replace(/[.:*()"_,=]+/g, " ")
    .replace(/^\s*(?:\d{4}\s*-\s*\d{4}(?:\d{2})?|\d{2,6})\s+/, "")
    // "Palkkakausi 2026/17" has the number of the pay run before the dates.
    .replace(/(\p{L})\s+(?:20\d{2}\s*\/\s*\d{1,2}|\d{1,2}\s*\/\s*20\d{2})\s*$/u, "$1")
    .replace(/\s*(?:€|\beur|\be)\s*$/, " ")
    .replace(/(\p{L})-(?=\p{L})/gu, "$1 ")
    .replace(/\s+/g, " ")
    .replace(/^[-–\s]+|[-–\s]+$/g, "");
}

function readLabel(text) {
  const label = normalizeLabel(text);
  if (!label) return null;
  const match = value => FIELD_LABELS.find(([, re]) => re.test(value))?.[0] ?? null;
  if (/^veronalainen kertymä$/.test(label)) return { key: "taxable", scope: "running" };
  const direct = match(label);
  if (direct) return { key: direct, scope: null };
  for (const [scope, re] of SCOPE_AFFIX) {
    if (!re.test(label)) continue;
    const name = label.replace(re, "").trim();
    const key = /^(?:veronalainen|veronalaiset|ennakonpidätyksen alainen)$/.test(name) ? "taxable" : match(name);
    if (key && !["payDate", "period"].includes(key)) return { key, scope };
  }
  return null;
}

function readScope(text) {
  const raw = String(text).trim().toLocaleLowerCase("fi-FI");
  const label = normalizeLabel(text) || raw;
  const year = raw.match(/^(?:vuosi |kaikki vuoden )?(20\d{2})(?: maksupäivien palkat)?:?$/)?.[1];
  if (year) return `year:${year}`;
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

// "7,5 h", "1 *", "0,043" or "245 kg": how many, or how much for one.
const QUANTITY_RE = /^[\s*×x=]*-?\d+(?:[.,]\d+)?\s*(?:h|t|kpl|kg|km|pv|pvä|krt|st|tim|pcs|hrs?|days?|%)?[\s*×x=]*$/i;

function rowSegments(row) {
  const segments = [];
  for (const cell of row.cells) {
    const perChar = (cell.x1 - cell.x0) / Math.max(1, cell.text.length);
    const push = (type, from, to, value = null) => {
      const text = cell.text.slice(from, to);
      const lead = text.length - text.trimStart().length;
      if (!text.trim()) return;
      // Separators and currency marks carry no meaning of their own.
      if (type === "text" && /^[\s\-–—:.€()*×=|/]*$|^\s*(?:eur|e)\s*$/i.test(text) && !/^\s*€\s*$/.test(cell.text)) return;
      if (type === "text" && segments.length && QUANTITY_RE.test(text) && !/^\s*20\d{2}\s*$/.test(text)) type = "quantity";
      const segment = { type, text: text.trim(), value,
        x0: cell.x0 + (from + lead) * perChar, x1: cell.x0 + (from + text.trimEnd().length) * perChar };
      segments.push(segment);
    };
    let at = 0;
    for (const match of cell.text.matchAll(TOKEN_RE)) {
      push("text", at, match.index);
      const end = match.index + match[0].length;
      // "150,00 h" is time, not money.
      const unit = /^\s*(?:h|t|kpl|kg|km|pv|krt|st|tim|pcs|hrs?|days?)(?![\p{L}])/iu.exec(cell.text.slice(end));
      if (match.groups.date) push("date", match.index, end, toIso(match[0]));
      else if (match.groups.percent) push("percent", match.index, end);
      else push(unit ? "quantity" : "money", match.index, end, toNumber(match[0]));
      if (match.groups.money && unit) segments.at(-1).unit = unit[0].trim().toLowerCase();
      at = end + (match.groups.money && unit ? unit[0].length : 0);
    }
    push("text", at, cell.text.length);
  }
  for (const segment of segments) {
    if (segment.type !== "text") continue;
    segment.label = readLabel(segment.text);
    segment.scope = readScope(segment.text);
  }
  const heading = !segments.some(segment => segment.type === "money");
  return segments.flatMap(segment => segment.type !== "text" || segment.label || segment.scope ? [segment] :
    segments[segments.indexOf(segment) + 1]?.type === "date" ? splitDateLabel(segment, row.cells) : heading ? splitHeading(segment, row.cells) : [segment]);
}

const partsOf = (segment, cells) => cells.find(cell => cell.x0 <= segment.x0 + 1 && cell.x1 >= segment.x1 - 1)?.parts ?? [];

// "Pankki Oy" and "Maksupäivä" are two texts in the file but touch each other on
// the paper. Only a text that is separate in the file counts as the name.
function splitDateLabel(segment, cells) {
  for (const part of partsOf(segment, cells)) {
    const text = part.text.split(/\s*\d/)[0];
    const label = readLabel(text);
    if (part.x0 <= segment.x0 + 1 || !["payDate", "period"].includes(label?.key) || !segment.text.endsWith(text)) continue;
    return [{ ...segment, text: segment.text.slice(0, -text.length).trim(), x1: part.x0 }, { ...segment, text, x0: part.x0, label, scope: null }];
  }
  return [segment];
}

// Headings of narrow columns stand so close that they look like one text:
// "Palkkakausi Vuoden alusta". It is divided only when every part is a heading.
function splitHeading(segment, cells) {
  const words = partsOf(segment, cells).flatMap(part => {
    const perChar = (part.x1 - part.x0) / Math.max(1, part.text.length);
    return [...part.text.matchAll(/\S+/g)].map(match => ({ text: match[0], x0: part.x0 + match.index * perChar, x1: part.x0 + (match.index + match[0].length) * perChar }));
  });
  if (words.length < 2 || words.length > 12 || /\d/.test(segment.text) || words.map(word => word.text).join(" ") !== segment.text) return [segment];
  const divide = from => {
    if (from === words.length) return [];
    for (let to = words.length; to > from; to--) {
      const text = words.slice(from, to).map(word => word.text).join(" ");
      const piece = { type: "text", text, value: null, x0: words[from].x0, x1: words[to - 1].x1, label: readLabel(text), scope: readScope(text) };
      const rest = piece.label || piece.scope ? divide(to) : null;
      if (rest) return [piece, ...rest];
    }
    return null;
  };
  return divide(0) ?? [segment];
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
  // A pay row can have dates too, one such row below another: they have amounts.
  if (row.some(s => s.label || s.type === "money")) return null;
  const starts = row.filter(s => s.type === "date");
  const ends = next?.filter(s => s.type === "date") ?? [];
  if (starts.length < 2 || starts.length !== ends.length) return null;
  if (!starts.every((s, i) => near(s.x0, ends[i].x0, 14) || near(s.x1, ends[i].x1, 14))) return null;
  if (!starts.every((s, i) => s.value && ends[i].value && s.value <= ends[i].value)) return null;
  return starts.map((s, i) => ({ x0: Math.min(s.x0, ends[i].x0), x1: Math.max(s.x1, ends[i].x1), range: [s.value, ends[i].value] }));
}

// One row can show quantity × price = amount, or percent × base = amount. A
// subtotal of several rows may follow in a column of its own.
function rowAmount(values) {
  for (let i = 0; i + 2 < values.length; i++) {
    const [a, b, amount] = values.slice(i, i + 3);
    const product = Math.abs(a * b);
    // The printed quantity and price are rounded, so the product is not exact.
    const limit = 0.006 * (Math.abs(a) + Math.abs(b)) + 0.011;
    if (near(product, Math.abs(amount), Math.min(limit, 1)) || near(product / 100, Math.abs(amount), 0.06)) return { amount, rest: values.slice(i + 3) };
  }
  return null;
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

// Dates in the box below "Maksupäivä" or "Palkkakausi". A period is two dates, and
// the second one can reach outside the heading.
function datesBelow(rows, index, segments, label) {
  const heads = segments.filter(s => s.label && ["payDate", "period"].includes(s.label.key));
  const next = rows[index + 1];
  if (!next || rows[index].y - next.y > rows[index].size * 2.8) return [];
  const all = next.segments.filter(s => s.type === "date");
  // Both headings side by side with three dates below: the order can be read
  // from the places, also when the row starts with a name or a title.
  if (heads.length === 2 && all.length === 3) {
    // The dash between two of the dates tells which ones are the period.
    const dates = String.raw`\d{1,2}\.\d{1,2}\.\d{4}`;
    const line = next.cells.map(cell => cell.text).join(" ");
    const last = new RegExp(`${dates} +${dates} ?[-–—] ?${dates}`).test(line);
    if (last === new RegExp(`${dates} ?[-–—] ?${dates} +${dates}`).test(line)) return [];
    const [one, pair] = last ? [all[0], all.slice(1)] : [all[2], all.slice(0, 2)];
    const order = last === (heads[0].label.key === "payDate");
    const headOf = key => heads.find(s => s.label.key === key);
    const under = (value, head) => near(value.x0, head.x0, 14) || Math.min(value.x1, head.x1) > Math.max(value.x0, head.x0);
    if (order && under(one, headOf("payDate")) && under(pair[0], headOf("period"))) return label.label.key === "payDate" ? [one] : pair;
    return [];
  }
  const found = valueBelow(rows, index, segments, label, "date");
  if (label.label.key !== "period" || found.length !== 1) return found;
  const second = all[all.indexOf(found[0]) + 1];
  return second && second.x0 - found[0].x1 < 20 ? [found[0], second] : found;
}

// Amounts that are never a part of the pay: limits of the tax card, balances,
// the basis of the pay and the employer's own costs.
const INFO_RE = new RegExp("\\binfo\\b|\\bpalkaton\\b|tuloraja|verokort|raja\\b|kerty(?:mä|vä|nyt)|kumul|\\bkta\\b|\\bpp\\b|\\btkp\\b|\\batp\\b|keskitunti|keskimääräi|saldo|säästö|jäljellä|loma(?:päiv|oikeu)|" +
  "^(?:kiinteä ?palkka|tuntipalkka|kuukausipalkka|peruspalkka|tuntip)$|päivärahamaksu|sava|\\bsvpvr\\b|sairausvakuutu|työnantaja|arbetsgivar|employer|^huom|^obs|^note|" +
  "^verotiedot|perus %|lisä %|skattekort|inkomstgräns|tax card|income limit|lisätieto|perus-?%|lisä-?%|perusprosen|lisäprosen|prosentti");
const PAY_BASIS_RE = /^(?:kiinteä ?palkka|tuntipalkka|kuukausipalkka|peruspalkka|tuntip)$/;
const TOTAL_RE = /(?:^|\s)(?:yhteensä|yht|summa|total|totalt|sammanlagt)$|^total\s/;

const TOTALS = new Set(["gross", "taxable", "cash", "paid", "net", "withholding"]);
const DEDUCTION_KEYS = ["withholding", "pension", "unemployment", "union", "other"];

// Titles side by side start tables of their own; otherwise they head columns.
function panelsOf(scoped, following) {
  const others = scoped.slice(1);
  const starts = segment => following.slice(0, 3).some(row => row.segments.some(s => s.type === "text" && !s.scope && near(s.x0, segment.x0, 8)));
  return scoped.every(s => s.scope !== "other") && others.every(starts) ? scoped.map(s => ({ x0: s.x0, scope: s.scope })) : null;
}

// Pay on the left and deductions on the right, both as lists of their own. Such a
// row is two rows. They are read one list after the other.
function besideEachOther(rows) {
  const starts = rows.flatMap(({ segments }) => {
    const first = segments.findIndex(s => s.type === "money");
    const right = segments.find((s, i) => i > first && first > 0 && s.type === "text");
    return right && DEDUCTION_KEYS.includes(right.label?.key) && !segments.slice(0, first).some(s => s.scope || DEDUCTION_KEYS.includes(s.label?.key)) && segments.slice(segments.indexOf(right)).some(s => s.type === "money") ? [right.x0] : [];
  });
  const at = starts.find(x => starts.filter(other => near(other, x, 4)).length >= 2);
  // Titles above the lists give them their meaning, such as "Vuoden alusta".
  if (at == null || rows.some(row => row.segments.some(s => s.scope && s.scope !== "other" && near(s.x0, at, 8)))) return rows;
  const edge = at - 3;
  const paired = row => row.segments.some(s => near(s.x0, at, 4));
  const from = rows.findIndex(paired);
  let to = from;
  // The list on the left can go on alone. A text across both lists ends them.
  for (let i = from; i < rows.length && rows[i].segments.every(s => s.x0 >= edge || s.x1 <= edge); i++) if (paired(rows[i])) to = i;
  while (rows[to + 1]?.segments.every(s => s.x1 <= edge) && rows[to + 1].segments.some(s => s.type === "money")) to++;
  const side = (row, own) => ({ ...row, cells: row.cells.filter(cell => own(cell)), segments: row.segments.filter(own) });
  const block = rows.slice(from, to + 1);
  const half = own => block.map(row => side(row, own)).filter(row => row.segments.length);
  return [...rows.slice(0, from), ...half(s => s.x0 < edge), ...half(s => s.x0 >= edge), ...rows.slice(to + 1)];
}

function collect(layout) {
  const observations = [];
  const rowsOfPeriod = [];
  const ambiguous = new Set();
  const dates = { payDate: new Set(), period: new Set(), detailPeriod: new Set(), broken: new Set() };

  let section = null;
  layout.pages.forEach((page, pageIndex) => {
    const rows = besideEachOther(page.map(row => ({ ...row, segments: rowSegments(row) })));
    let columns = null;
    // Facts of the employment can go on from below the year's totals to the next
    // page. A page with a pay, tax or paid amount of its own starts from the period.
    const goesOn = section && section !== "period" && !rows.some(row => row.segments.some(s => s.label && !["payDate", "period"].includes(s.label.key)));
    if (!goesOn) section = null;
    let panels = null;

    rows.forEach((row, index) => {
      const { segments } = row;
      const line = row.cells.map(cell => cell.text).join(" ");
      const at = { page: pageIndex + 1, text: line };
      const add = (key, scope, value, extra = {}) => observations.push({ key, scope: scope ?? "period", value, ...at, segments, line: index, ...extra });
      const labels = segments.filter(s => s.label);
      const amounts = segments.filter(s => s.type === "money");
      const amountLabels = labels.filter(s => !["payDate", "period"].includes(s.label.key));

      const ranges = dateRangeColumns(segments, rows[index + 1]?.segments);
      if (ranges) { columns = ranges; section = null; panels = null; return; }

      if (!amounts.length && !segments.some(s => s.type === "date")) {
        const scoped = segments.filter(s => s.scope);
        const known = scoped.filter(s => s.scope !== "other");
        const side = known.length > 1 && scoped.length === segments.length ? panelsOf(known, rows.slice(index + 1)) : null;
        const plain = !amountLabels.length;
        if (side) { panels = side; columns = null; section = null; }
        else if (plain && (scoped.length >= 2 && known.length || known.length && segments[0].x0 > 200)) {
          // A header inside a table that already has a meaning: "Palkkalaji, Yhteensä".
          if (!(panels || section) || known.some(s => s.scope !== "period")) {
            columns = scoped.map(s => ({ x0: s.x0, x1: s.x1, scope: s.scope }));
            section = null; panels = null;
          }
        } else if (plain && scoped.length === 1 && segments[0] === scoped[0]) {
          if (scoped[0].scope !== "other") { section = scoped[0].scope; columns = null; panels = null; }
        }
      }
      // A grid can start with the name of the period: "Vuoden alusta | Rahapalkka".
      // or "Vuoden alusta: Veronalainen tulo 1,00 Ennakonpidätys 1,00".
      const opening = segments[0]?.label && ["ytd", "previous"].includes(segments[0].label.scope) && /^(?:vuoden alusta|ytd)/.test(normalizeLabel(segments[0].text));
      const rowScope = opening ? segments[0].label.scope : segments[0]?.scope && !segments[0].label && amountLabels.length ? segments[0].scope : null;
      const scopeAt = x => rowScope ?? (panels ? panels.filter(panel => panel.x0 <= x + 8).at(-1)?.scope ?? "other" : section);
      // "Veronalainen kertymä" below "Vuoden alusta" is the year's total.
      const scopeOf = (scope, x) => scope === "running" && /^(?:ytd|year:)/.test(scopeAt(x) ?? "") ? scopeAt(x) : scope ?? scopeAt(x);
      const taken = new Set();

      for (const label of labels) {
        const { key, scope } = label.label;
        const rest = segments.slice(segments.indexOf(label) + 1);
        const stop = rest.findIndex(s => s.type === "text");
        const inline = stop < 0 ? rest : rest.slice(0, stop);

        if (key === "payDate" || key === "period") {
          let found = inline.filter(s => s.type === "date");
          if (!found.length && !inline.length) found = datesBelow(rows, index, segments, label);
          if (found.some(s => !s.value)) dates.broken.add(key);
          if (key === "payDate" && found.length === 1 && found[0].value) dates.payDate.add(found[0].value);
          if (key === "period" && found.length === 2 && found.every(s => s.value)) {
            // "Ajalta" can also date one pay row, such as a holiday.
            const detail = /^(?:ajalta|ajanjakso)$/.test(normalizeLabel(label.text));
            dates[detail ? "detailPeriod" : "period"].add(found.map(s => s.value).join("|"));
          }
          if (found.length) (dates[`${key}At`] ??= []).push(at);
          continue;
        }

        const named = { label: normalizeLabel(label.text), total: TOTAL_RE.test(normalizeLabel(label.text)) };
        const values = inline.filter(s => s.type === "money");
        if (!values.length) {
          const below = amounts.length ? [] : valueBelow(rows, index, segments, label, "money");
          if (below.length === 1) { add(key, scopeOf(scope, label.x0), below[0].value, { ...named, x1: below[0].x1 }); below[0].taken = true; }
          continue;
        }
        for (const value of values) taken.add(value);
        // "3" and "120,00" side by side: 120 or 3 120. A total must not be guessed.
        if (TOTALS.has(key) && values.some(value => {
          const before = segments[segments.indexOf(value) - 1];
          return before?.type === "quantity" && /^[-+]?\d{1,3}$/.test(before.text) && /^\d{3},/.test(value.text) && value.x0 - before.x1 < row.size * 1.5;
        })) { ambiguous.add(key); continue; }
        if (columns && !scope && !rowScope) {
          const placed = values.map(value => ({ value, column: columnFor(value, columns) }));
          const useful = placed.filter(p => p.column && p.column.scope !== "other");
          const used = new Set(useful.map(p => p.column));
          if (useful.length && used.size === useful.length) {
            for (const { value, column } of useful) add(key, column.scope ?? "range", value.value, { ...named, range: column.range, x1: value.x1 });
            continue;
          }
          if (columns.some(column => column.scope !== "period" && column.scope !== "other")) {
            ambiguous.add(key);
            continue;
          }
        }
        const numbers = values.map(v => v.value);
        // "87 km 0,55 47,85": the count has a unit but no decimals.
        const count = inline.find(s => s.type === "quantity" && s.value == null && s.x1 <= values[0].x0)?.text.match(/\d+(?:[.,]\d+)?/)?.[0];
        const counts = count && numbers.length === 2 ? [toNumber(count)] : null;
        const where = scopeOf(scope, label.x0);
        if (values.length === 1) add(key, where, numbers[0], { ...named, x1: values[0].x1 });
        else {
          const found = rowAmount(counts ? [...counts, ...numbers] : numbers);
          const last = numbers.at(-1);
          if (found) {
            add(key, where, found.amount, { ...named, x1: values[numbers.indexOf(found.amount)].x1 });
            for (const value of found.rest) add("unknown", where, value, { total: true, x1: values.at(-1).x1 });
          } else if (values.length === 2 && same(numbers[0], last)) add(key, where, last, { ...named, x1: values[1].x1 });
          // "7,15 -233,40": a percentage and an amount. The gross pay proves it.
          else if (values.length === 2 && numbers[0] > 0 && numbers[0] < 100) add(key, where, last, { ...named, rate: numbers[0], x1: values[1].x1 });
          // "18 077,71 -1 044,16": the income so far and the amount taken from the pay.
          else if (DEDUCTION_KEYS.includes(key) && last < 0 && numbers.slice(0, -1).every(n => n > 0) && numbers.at(-2) > -last) add(key, where, last, { ...named, x1: values.at(-1).x1 });
          else ambiguous.add(key);
        }
      }

      // Every other amount of the row belongs to a name this reader does not know.
      const open = amounts.filter(value => !taken.has(value) && !value.taken);
      if (open.length) {
        const groups = [];
        for (const value of open) {
          const before = segments.slice(0, segments.indexOf(value)).filter(s => s.type === "text").at(-1) ?? null;
          const group = groups.find(g => g.name === before);
          if (group) group.values.push(value); else groups.push({ name: before, values: [value] });
        }
        for (const { name, values } of groups) {
          const nameParts = segments.slice(0, segments.indexOf(values[0])).filter(s => s.type === "text" || s.type === "percent");
          let label = normalizeLabel(nameParts.map(s => s.text).join(" "));
          // In a grid the name is above the amount.
          if (!label) label = normalizeLabel(rows[index - 1]?.segments.find(s => s.type === "text" && (near(s.x0, values[0].x0, 8) || near(s.x1, values[0].x1, 8)))?.text ?? "");
          let where = name ? scopeOf(null, name.x0) : scopeAt(values[0].x0);
          let kept = values;
          if (columns) {
            const placed = values.map(value => ({ value, column: columnFor(value, columns) })).filter(p => p.column && p.column.scope !== "other");
            if (placed.length) { kept = [placed.find(p => p.column.scope === "period")?.value].filter(Boolean); where = "period"; if (!kept.length) continue; }
          }
          where = SCOPE_AFFIX.find(([, re]) => re.test(label))?.[0] ?? where;
          // Words after the amount: a sentence, not a row of a table.
          const after = segments.slice(segments.indexOf(values.at(-1)) + 1).find(s => s.type === "text");
          const sentence = after && row.cells.some(cell => cell.x0 <= values[0].x0 + 1 && cell.x1 >= after.x1 - 1);
          const numbers = kept.map(v => v.value);
          const found = numbers.length > 2 ? rowAmount(numbers) : null;
          const list = !name ? numbers.map(value => ({ value, total: true })) :
            found ? [{ value: found.amount }, ...found.rest.map(value => ({ value, total: true }))] : [{ value: numbers.at(-1) }];
          for (const item of list) add("unknown", where, item.value, { ...item, label, sentence, total: item.total || TOTAL_RE.test(label), x0: kept.at(-1).x0, x1: kept.at(-1).x1 });
        }
      }
    });
  });
  return { observations, dates, ambiguous };
}

export const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;

const TITLE_RE = /palkkalaskelma|palkkaerittely|ansioerittely|palkkatodistus|lönespecifikation|lönebesked|löneuträkning|pay ?slip|salary slip|(?:payroll|pay|salary) statement/i;

// Pension and unemployment insurance are about 8 %, union fees a few per cent more.
const MAX_OTHER_SHARE = 0.15;

const FOREIGN_MONEY_RE = /(?<![\p{L}\d])(?:SEK|NOK|DKK|USD|GBP|kr|kronor)(?![\p{L}\d])|[$£]/u;

// What was found on the paper, before anything is decided. `payDate` is null
// when the paper has none or several.
function readFacts(layout) {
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
  const periods = [...[dates.period, dates.detailPeriod, rangePeriods].find(set => set.size) ?? []];
  return { observations, dates, ambiguous, payDates, payDate, periods };
}

// Kinds of pay that a summary below the deductions prints again: "Lomarahat 1 200,00".
const PAY_AGAIN_RE = /^(?:(?:vuosi)?loma(?:raha|rahat|palkka|palkat|korvaus|korvaukset)|lomaltapaluuraha|lomaltapaluurahat|semester(?:penning|premie|lön|ersättning)|holiday (?:pay|bonus|compensation))$/;
// They are information only when the rows above the deductions already give the pay.
function paidAgain(rows, totals) {
  const first = rows.findIndex(o => DEDUCTION_KEYS.includes(o.key));
  const again = rows.filter((o, index) => first >= 0 && index > first && o.key === "unknown" && PAY_AGAIN_RE.test(o.label ?? ""));
  if (!again.length) return new Set();
  const above = rows.slice(0, first).filter(o => o.key === "unknown" && !o.sentence && !o.total && !same(o.value, 0))
    .map(o => ({ value: o.value, kind: INFO_RE.test(o.label ?? "") ? "info" : "unknown" }));
  return new Set(payAmong(above, totals) ? again : []);
}

// The rows that have to explain the pay of this period.
function rowsToProve(facts, gross, paid) {
  const inPeriod = facts.observations.filter(o => o.scope === "period");
  const isInfo = o => o.key === "unknown" && INFO_RE.test(o.label);
  // "Kuukausipalkka 3 000,00" is a pay row in the table and only the basis of the
  // pay in the heading. In the table it is in line with the other amounts.
  const table = inPeriod.filter(o => !isInfo(o) && !o.sentence);
  const alone = !table.some(o => o.key === "unknown");
  const again = paidAgain(inPeriod, unique([gross, gross - sum(inPeriod.filter(o => o.key === "benefit").map(o => o.value))]));
  const rows = [];
  for (const o of inPeriod) {
    let kind = o.key;
    if (o.key === "paid" || o.key === "net") continue;
    if (o.rate != null && !near(gross * o.rate / 100, Math.abs(o.value), 0.02)) return null;
    if (o.key === "unknown") {
      if (o.sentence) continue;
      const basis = PAY_BASIS_RE.test(o.label) && (alone || table.some(other => near(other.x1, o.x1, 4) || near(other.x0, o.x0, 2)));
      if (isInfo(o) && !basis || again.has(o)) kind = "info";
    }
    rows.push({ kind, value: o.value, total: o.total, label: o.label, page: o.page, text: o.text });
  }
  return rows;
}

const ROW_KINDS = { withholding: "withholding", pension: "pension", unemployment: "unemployment_insurance", union: "union_fee", other: "other_deduction", benefit: "benefit", allowance: "expense_allowance", unknown: null };

// Hours and price that stand before the amount. They count only when together they
// give the amount, or when the number is printed with a unit of time.
const TIME_UNIT = /^(?:h|t|tim|hrs?)$/;
function rowUnits(segments, amount) {
  const end = segments.findIndex(s => s.type === "money" && same(s.value, amount.value) && (amount.x1 == null || near(s.x1, amount.x1, 0.5)));
  const before = segments.slice(0, Math.max(0, end));
  const from = before.findLastIndex(s => s.type === "text" && /\p{L}{3}/u.test(s.text)) + 1;
  const numbers = before.slice(from).map(s => ({ value: s.value ?? (/\d/.test(s.text) ? toNumber(s.text.match(/-?\d+(?:[.,]\d+)?/)[0]) : null),
    unit: s.unit ?? (s.type === "quantity" ? s.text.match(/(?:^|[\d\s])(h|t|pvä|pv|kpl|km|tim|hrs?|pcs|st|days?)(?:$|[\s*×x=])/i)?.[1]?.toLowerCase() ?? null : null) })).filter(item => item.value != null);
  for (let i = 0; i + 1 < numbers.length; i++) {
    const [quantity, price] = [numbers[i], numbers[i + 1]];
    const limit = 0.006 * (Math.abs(quantity.value) + Math.abs(price.value)) + 0.011;
    if (quantity.value === 1 && same(price.value, amount.value)) return {};
    if ([1, 0.5, 1.5, 2, 2.5, 3].some(times => near(Math.abs(quantity.value * price.value * times), Math.abs(amount.value), limit * times))) {
      return { quantity: quantity.value, unitPrice: price.value, unitType: TIME_UNIT.test(quantity.unit) ? "h" : quantity.unit ?? "unit" };
    }
  }
  const timed = numbers.find(item => TIME_UNIT.test(item.unit));
  return timed ? { quantity: timed.value, unitType: "h" } : {};
}

// The name as it is printed, without the pay code or the days in front of it.
function rowName(o) {
  const end = o.segments.findIndex(s => s.type === "money" && same(s.value, o.value));
  const words = o.segments.slice(0, Math.max(0, end)).filter(s => s.type === "text" || s.type === "percent").map(s => s.text);
  const text = (words.length ? words.join(" ") : o.label ?? "").replace(/\s+/g, " ").trim();
  const code = /^(\d{2,6})(?=\s+\p{L})/u.exec(text)?.[1] ?? null;
  const label = text.replace(/^(?:\d{4}\s*-\s*\d{4}(?:\d{2})?|\d{2,6})\s+(?=\p{L})/u, "").replace(/[\s:*=(]+$/, "").trim();
  return { code: code && code.length >= 3 ? code : null, label: label || o.label };
}

/**
 * Every pay and deduction row of the pay period, whatever the row is called.
 * Totals, tax card facts and rows of the year are left out. `gross` helps to
 * decide about rows that look like information. Returns { rows, gap }: `gap` is
 * how much of the gross pay the rows do not explain, null when it is not known.
 */
export function readPayRows(layout, gross = null, withholding = null) {
  const all = collect(layout).observations.filter(o => o.scope === "period" && o.key in ROW_KINDS && !o.sentence && !o.total && !same(o.value, 0));
  // Known rows printed again in a summary. Two equal rows one after the other are two rows.
  const kept = [];
  for (const o of all) {
    const twin = kept.find(other => other.key === o.key && same(Math.abs(other.value), Math.abs(o.value)) &&
      (o.key !== "unknown" ? !(other.page === o.page && (o.line === other.line || o.line - other.line === 1) && normalizeLabel(rowName(other).label) === normalizeLabel(rowName(o).label)) : normalizeLabel(rowName(other).label) === normalizeLabel(rowName(o).label) && other.page !== o.page));
    if (!twin) kept.push(o);
  }
  // A summary can also print the sum of the rows of one kind.
  for (const key of ["withholding", "pension", "unemployment"]) {
    const rows = kept.filter(o => o.key === key);
    const last = rows.at(-1);
    if (rows.length > 2 && same(Math.abs(sum(rows.slice(0, -1).map(o => o.value))), Math.abs(last.value))) kept.splice(kept.indexOf(last), 1);
    else if (key === "withholding" && withholding != null && rows.length === 2 && rows.some(o => same(Math.abs(o.value), withholding)) && !same(Math.abs(sum(rows.map(o => o.value))), withholding)) {
      kept.splice(kept.indexOf(rows.find(o => !same(Math.abs(o.value), withholding))), 1);
    }
  }
  const firstDeduction = kept.findIndex(o => DEDUCTION_KEYS.includes(o.key));
  const isInfo = o => o.key === "unknown" && INFO_RE.test(o.label ?? "");
  const printedPay = kept.filter((o, index) => o.key === "unknown" && (firstDeduction < 0 || index < firstDeduction));
  const benefits = kept.filter(o => o.key === "benefit");
  const totals = gross == null ? [] : unique([gross, gross - sum(benefits.map(o => o.value))]);
  const named = printedPay.filter(o => !isInfo(o));
  const again = paidAgain(kept, totals);
  const pay = totals.length ? payAmong(printedPay.map(o => Object.assign(o, { kind: isInfo(o) ? "info" : "unknown" })), totals) : null;
  const chosen = pay ?? new Set(named);
  const gaps = totals.map(total => Math.round((total - sum([...chosen].map(o => o.value))) * 100) / 100);
  const gap = pay ? 0 : gaps.sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? null;
  const rows = kept.filter(o => !again.has(o)).filter(o => o.key !== "unknown" || chosen.has(o) || !isInfo(o) && (o.value < 0 || firstDeduction >= 0 && kept.indexOf(o) >= firstDeduction));
  return { gap, rows: rows.map(o => {
    const deduction = DEDUCTION_KEYS.includes(o.key);
    const { quantity = null, unitPrice = null, unitType = null } = deduction ? {} : rowUnits(o.segments, o);
    return { ...rowName(o), kind: ROW_KINDS[o.key], quantity, unitPrice, unitType, amount: o.value, text: o.text };
  }) };
}

// Tries to prove a gross and a paid amount from every other amount.
function prove(facts, gross, paid, accepted) {
  // A row that could not be read may hide a deduction, so nothing is proven.
  const unread = [...facts.ambiguous].some(key => !["paid", "net"].includes(key));
  const rows = unread ? null : rowsToProve(facts, gross, paid);
  return rows ? proveAmounts(rows, gross, paid, accepted) : { reason: "Yhdellä rivillä on useita lukuja, joiden merkitys jäi auki" };
}

// Returns the fields this reader found. Each has a value, a confidence and the
// source shown to the user. `known` can hold amounts and row names (a Set) that the
// user has taught.
export function readLayout(layout, known = {}) {
  const facts = readFacts(layout);
  const { observations, dates, ambiguous, payDates, payDate, periods } = facts;
  const scoped = scope => key => observations.filter(o => o.key === key && o.scope === scope).map(o => o.value);
  const period = scoped("period");
  const ytd = scoped("ytd");
  const single = values => { const all = unique(values); return all.length === 1 ? all[0] : null; };

  // Several periods mean several payslips, even when date and amounts match.
  const severalPeriods = periods.length > 1;
  const [periodStart, periodEnd] = periods.length === 1 ? periods[0].split("|") : [null, null];
  const periodOk = !severalPeriods && !dates.broken.has("period") && (!periodStart || periodStart <= periodEnd && daysBetween(periodStart, periodEnd) <= 45);

  const grossKey = ["taxable", "gross", "cash"].find(key => period(key).length) ?? null;
  const grossValues = grossKey ? unique(period(grossKey)) : known.gross != null ? [known.gross] : [];
  const gross = single(grossValues);
  const netKey = ["paid", "net"].find(key => period(key).length) ?? null;
  const netValues = netKey ? unique(period(netKey)) : known.net != null ? [known.net] : [];
  const net = single(netValues);
  // Money paid out alone does not tell the taxable amount.
  const proof = gross == null || net == null ? { reason: gross == null ? "Kauden bruttopalkkaa ei löytynyt yksiselitteisesti" : "Maksettavaa summaa ei löytynyt yksiselitteisesti" } :
    grossKey === "cash" ? { reason: "Laskelmassa on vain rahapalkka, ei veronalaista palkkaa" } :
    FOREIGN_MONEY_RE.test(layout.text) ? { reason: "Summat voivat olla muussa valuutassa kuin eurossa" } : prove(facts, gross, net, known.rows);
  const verified = !proof.reason;

  const ytdKey = ["taxable", grossKey, "gross", "cash"].find(key => key && ytd(key).length) ?? null;
  const running = ytdKey ? null : single(scoped("running")("taxable")) ?? single(scoped("running")(grossKey));
  const ytdValue = ytdKey ? single(ytd(ytdKey)) : running;
  // Later in the year an equal amount can also mean that a table was misread,
  // and a large total in January can be last year's.
  const january = payDate?.slice(5, 7) === "01";
  const ytdPlausible = ytdValue != null && gross != null && ytdValue >= gross - TOLERANCE && (january ? ytdValue <= gross * 3.5 : !same(ytdValue, gross));
  const ytdSafe = verified && (ytdKey === "taxable" || ytdKey != null && ytdKey === grossKey && ytdKey !== "cash") && ytdPlausible;

  const payDateOk = periodOk && !dates.broken.has("payDate") && (!periodStart || daysBetween(periodStart, payDate) >= 0 && daysBetween(periodEnd, payDate) <= 100);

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
  put("ytdTaxableIncome", ytdValue, ytdSafe ? VERIFIED : UNVERIFIED,
    running != null ? "Kertymä, jonka alkupäivää laskelma ei kerro" :
      ytdKey === "cash" ? "Rahapalkka vuoden alusta. Lisää siihen vuoden luontoisedut, jos niitä on ollut" :
      gross != null && ytdValue < gross - TOLERANCE ? "Kertymä on kauden bruttoa pienempi" :
      january && gross != null && !ytdPlausible ? "Kertymä on tammikuuksi suuri, se voi olla viime vuoden summa" : "Bruttopalkka vuoden alusta", { weak: ytdKey === "cash" || running != null });
  put("cashPay", single(period("cash")), UNVERIFIED, "Rahapalkka");
  const withheld = verified ? proof.withholding : single(period("withholding").map(Math.abs));
  put("withholdingPeriod", withheld == null ? null : -withheld || 0, verified ? VERIFIED : UNVERIFIED, "Ennakonpidätys kaudelta");
  put("previousYearTaxableIncome", single(scoped("previous")("taxable")), UNVERIFIED, "Veronalainen ansio edelliseltä vuodelta");
  const withheldYear = single(ytd("withholding").map(Math.abs));
  put("withholdingYtd", withheldYear == null ? null : -withheldYear || 0, UNVERIFIED, "Ennakonpidätys vuoden alusta");

  const seen = new Set(observations.map(o => o.key));
  const looksLikePayslip = TITLE_RE.test(layout.text) ||
    seen.has("withholding") && (seen.has("pension") || seen.has("unemployment")) && (seen.has("gross") || seen.has("taxable"));
  const signals = [...new Set(observations.filter(o => o.key !== "unknown").map(o => `${o.scope}:${o.key}`))].sort().map(value => `layout:${value}`);
  // The line-based parser takes the first number after "Maksetaan". Tell it when
  // the row has several numbers whose meaning is open.
  const netUnclear = netValues.length !== 1 && (ambiguous.has("paid") || ambiguous.has("net"));
  const withholdingParts = verified ? unique(period("withholding").map(Math.abs)) : [];

  // Where each value stands on the paper, for the review.
  const at = (scope, ...keys) => observations.filter(o => o.scope === scope && keys.includes(o.key)).map(({ page, text }) => ({ page, text }));
  const evidence = { payDate: dates.payDateAt, payPeriodStart: dates.periodAt, payPeriodEnd: dates.periodAt, grossPay: at("period", grossKey), netPay: at("period", netKey),
    ytdTaxableIncome: at(ytdKey ? "ytd" : "running", ytdKey ?? "taxable"), withholdingPeriod: at("period", "withholding"), withholdingYtd: at("ytd", "withholding") };
  const periodVerified = periods.length === 1 && periodOk;
  // The names on the paper alone tell the amounts: the taxable pay and the year's
  // total by their full names, and the paid amount printed in two places. The rest
  // of the pay has to be a believable share for pension and other deductions.
  const tax = Math.max(0, ...period("withholding").map(Math.abs));
  const share = gross > 0 && net != null ? (gross - tax - net) / gross : -1;
  const clearlyNamed = grossKey === "taxable" && gross != null && netKey === "paid" && net != null && period("paid").length > 1 && tax > 0 &&
    ytdKey === "taxable" && ytdPlausible && !["taxable", "gross", "paid"].some(key => ambiguous.has(key)) && share >= 0 && share <= MAX_OTHER_SHARE && !FOREIGN_MONEY_RE.test(layout.text);
  return { fields, verified, reason: proof.reason ?? null, openRows: proof.openRows ?? [], calculation: proof.calculation ?? null, clearlyNamed, looksLikePayslip, signals, netUnclear, withholdingParts, evidence,
    periodVerified, payDateVerified: payDate != null && payDateOk, ytdVerified: ytdSafe, ytdPlausible };
}
