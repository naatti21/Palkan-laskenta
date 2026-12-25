import { extractPdf } from "./pdf-reader.js";
import { buildYearAnalysis, buildIncomeSourceDiagnostics } from "./analytics.js";
import { nameRows, ROW_NAMES_KEY, safeRowNames } from "./pay-rows.js";
import { forecastTaxCardLimit } from "./taxcard-forecast.js";
import { initInsightsUi, renderInsightsUi } from "./insights-ui.js";
import {initScenarioUi,renderScenarioUi} from "./scenario-ui.js";
import { PARSER_VERSION, parsePayslip, validate } from "./parser.js";
import { strangeRows, verifyPayslip } from "./payslip-verify.js";
import {
  applyLearnedMappings,
  learnMappingsFromCorrections,
  mergeMappingUpdates,
  rowNameHash,
  sanitizeMappings,
  sanitizeRowNames
} from "./learning.js";
import {
  VALUE_KEYS,
  incomeScope,
  parseBackupIncomeSources,
  projectPayroll,
  recordDifferences,
  visibleRevisions,
  applyUserCorrections,
  makeBackup,
  makeRecordFromParsed,
  parseBackup,
  parseBackupBankSnapshots,
  parseBackupLearnedProfiles,
  paymentState,
  paycycleOverlapEvidence,
  findRecordConflict
} from "./model.js";
import {
  clearAllRecords,
  getBankAnchors,
  getRowNames,
  restoreBankAnchors,
  getIncomeSources,
  createIncomeSource,
  assignMissingIncomeSources,
  getAllRecords,
  mergeManyRecords,
  migrateLegacyLocalStorage,
  upsertRecord,
  replaceRecord,
  saveRecordSeparately,
  getSetting,
  setSetting
} from "./storage.js";

let currentParsed = null;
let currentRawText = "";
let currentFingerprint = "";
let currentIncomeSourceId = null;
let incomeSources = [];
let batchQueue = null;
let appReadyPromise = null;
const selectedMissingSources = new Set();
function sourceName(id) {
  if (!id) return "Lähde määrittämättä";
  const source = incomeSources.find(source => source.id === id);
  return source?.name || "Tulolähde " + id.slice(0, 8);
}
async function populateIncomeSources() {
  incomeSources = await getIncomeSources();
  const select = el("incomeSourceSelect"), selected = select.value;
  select.replaceChildren(new Option("Lähde määrittämättä", ""));
  for (const source of incomeSources) select.add(new Option(sourceName(source.id), source.id));
  select.value = selected;
  batchQueue?.refreshSources();
}
let currentRecord = null;
let deferredInstallPrompt = null;
let selectedYear = null;
let currentLearnedProfile = null;
let currentReviewWasManualConfirmation = false;
let currentPendingRecord = null;
let currentConflict = null;
let currentPendingWasAutoParsed = false;
const LEARNED_PROFILES_KEY = "learnedLayoutProfiles:v1";

const fieldLabels = {
  payPeriodStart: "Palkkakausi alkaa",
  payPeriodEnd: "Palkkakausi päättyy",
  payDate: "Maksupäivä",
  grossPay: "Brutto / veronalainen palkka",
  netPay: "Netto",
  ytdTaxableIncome: "Veronalainen vuosikertymä",
  previousYearTaxableIncome: "Edellisen vuoden veronalainen",
  taxCardAccumulatedIncome: "Verokortin kertymä",
  withholdingPeriod: "Ennakonpidätys / jakso",
  withholdingYtd: "Ennakonpidätys vuoden alusta",
  taxRate: "Perusprosentti",
  taxLimit: "Tuloraja",
  additionalRate: "Lisäprosentti",
  kta: "KTA",
  pp: "PP",
  overtime100DailyHours: "OT 100 % vrk (h)",
  overtime50WeeklyHours: "OT 50 % vko (h)",
  overtime100WeeklyHours: "OT 100 % vko (h)",
  overtimeHours: "OT yhteensä (h)",
  overtimeCompensation: "OT-korotukset (€)",
  sundayHours: "Sunnuntaityö (h)",
  weeklyRestHours: "Viikkovapaa (h)",
  worktimeBankUseHours: "Työaikapankista käyttö (h)",
  worktimeBankAddHours: "Työaikapankin lisäys (h)"
};

const requiredFields = ["payDate", "grossPay", "netPay", "ytdTaxableIncome"];
const dateFields = new Set(["payPeriodStart", "payPeriodEnd", "payDate"]);
const moneyFields = new Set([
  "grossPay", "netPay", "ytdTaxableIncome", "previousYearTaxableIncome", "taxCardAccumulatedIncome",
  "withholdingPeriod", "withholdingYtd", "taxLimit", "kta", "pp", "overtimeCompensation"
]);
const percentFields = new Set(["taxRate", "additionalRate"]);

function fmtFieldValue(key, value) {
  if (value == null || value === "") return "–";
  if (dateFields.has(key)) return fmtDate(value);
  if (moneyFields.has(key)) return fmtMoney(value);
  if (percentFields.has(key)) return `${fmtNumber(value)} %`;
  return fmtNumber(value);
}

const el = id => document.getElementById(id);
const fmtMoney = n => n == null ? "–" : new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" }).format(n);
const fmtNumber = n => n == null ? "–" : new Intl.NumberFormat("fi-FI", { maximumFractionDigits: 2 }).format(n);
const fmtDate = iso => iso ? new Intl.DateTimeFormat("fi-FI").format(new Date(`${iso}T12:00:00`)) : "–";

function setView(name) {
  for (const button of document.querySelectorAll("[data-view-target]")) {
    button.classList.toggle("active", button.dataset.viewTarget === name);
  }
  for (const view of document.querySelectorAll("[data-view]")) {
    view.classList.toggle("hidden", view.dataset.view !== name);
  }
}

async function sha256(text) {
  const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function safeFingerprintPayload(parsed) {
  const values = Object.fromEntries(VALUE_KEYS.map(key => [key, parsed.fields?.[key]?.value ?? null]));
  const payLines = (parsed.payLines || []).map(line => ({
    code: line.code ?? null,
    label: line.label ?? null,
    category: line.category ?? "unknown",
    quantity: line.quantity ?? null,
    unitPrice: line.unitPrice ?? null,
    amount: line.amount ?? null
  }));
  return JSON.stringify({ values, payLines });
}

function normalizedSignals(signals) {
  return [...new Set((signals || []).filter(value => typeof value === "string" && value.length <= 80))].sort();
}

function profileId(signals) {
  return normalizedSignals(signals).join("|");
}

function profileSimilarity(a, b) {
  const A = new Set(normalizedSignals(a));
  const B = new Set(normalizedSignals(b));
  if (A.size < 3 || B.size < 3) return 0;
  const intersection = [...A].filter(value => B.has(value)).length;
  const union = new Set([...A, ...B]).size;
  return union ? intersection / union : 0;
}

async function getLearnedProfiles() {
  const value = await getSetting(LEARNED_PROFILES_KEY);
  return Array.isArray(value) ? value : [];
}

async function setLearnedProfiles(profiles) {
  const safe = (profiles || []).slice(0, 100).map(profile => ({
    id: String(profile.id || profileId(profile.signals)).slice(0, 120),
    signals: normalizedSignals(profile.signals).slice(0, 30),
    observations: Math.max(0, Math.min(9999, Number(profile.observations) || 0)),
    confirmations: Math.max(0, Math.min(999, Number(profile.confirmations) || 0)),
    autoParses: Math.max(0, Math.min(9999, Number(profile.autoParses) || 0)),
    mappings: sanitizeMappings(profile.mappings),
    rows: sanitizeRowNames(profile.rows),
    readingConfirmed: profile.readingConfirmed === true,
    sourceProfile: String(profile.sourceProfile || "learned-local").slice(0, 80),
    firstSeenAt: profile.firstSeenAt || null,
    lastSeenAt: profile.lastSeenAt || null
  })).filter(profile => profile.signals.length >= 3);
  await setSetting(LEARNED_PROFILES_KEY, safe);
  return safe;
}

async function findLearnedProfile(signals) {
  const profiles = await getLearnedProfiles();
  let best = null;
  let bestScore = 0;
  for (const profile of profiles) {
    const score = profileSimilarity(signals, profile.signals);
    if (score > bestScore) { best = profile; bestScore = score; }
  }
  if (bestScore < 0.8 || !best) return null;
  const trusted = (best.confirmations || 0) > 0 || (best.autoParses || 0) >= 2;
  return { ...best, score: bestScore, trusted };
}

async function applyProfileMappings(parsed, rawText, profile) {
  if (!profile?.mappings?.length) return { parsed, appliedFields: [] };
  const learnedValues = await applyLearnedMappings(rawText, profile.mappings);
  const appliedFields = [];

  for (const [field, value] of Object.entries(learnedValues)) {
    const meta = parsed.fields?.[field];
    // Learned mappings must not suppress parser-detected value conflicts.
    if (meta?.conflict || meta?.evidenceIssue) continue;
    if (!meta || meta.value == null || Number(meta.confidence || 0) < 0.95) {
      parsed.fields[field] = {
        value,
        confidence: 0.965,
        source: "Paikallinen vahvistettu kenttäkartta"
      };
      appliedFields.push(field);
    }
  }

  if (!appliedFields.length) return { parsed, appliedFields };

  const requiredFound = requiredFields.filter(key => parsed.fields?.[key]?.value != null).length;
  parsed.overallConfidence = requiredFound / requiredFields.length;
  parsed.notices = validate(parsed.fields);
  parsed.warnings = parsed.notices.map(notice => notice.message);

  if (requiredFound >= 3 && (parsed.documentType === "payslip" || profile.trusted || (parsed.signals || 0) >= 3)) {
    parsed.documentType = "payslip";
  }
  parsed.sourceProfile = `${parsed.sourceProfile || "generic-text-pdf"}+learned-local`;
  return { parsed, appliedFields };
}

// The names of strange rows that were confirmed on an earlier payslip of this
// structure. A name that is new is asked about once.
async function confirmedRows(parsed, layout, profile) {
  const accepted = new Set();
  if (!profile?.rows?.length) return accepted;
  for (const label of strangeRows(parsed, layout)) {
    if (profile.rows.includes(await rowNameHash(label))) accepted.add(label);
  }
  return accepted;
}

// The user saved the amounts as they were read, and the sums fit without the
// strange rows. So the same names need no question on the next payslip.
async function rowsToRemember(corrections) {
  const amounts = ["grossPay", "netPay", "ytdTaxableIncome", "withholdingPeriod"];
  if (currentRecord || amounts.some(key => corrections?.[key])) return [];
  const names = await Promise.all((currentParsed?.verification?.openRows || []).map(row => rowNameHash(row.label)));
  return names.filter(Boolean);
}

// The user saved clearly named amounts as they were read, although the rows of the
// payslip do not add up to them.
function readingToRemember(corrections) {
  const amounts = ["grossPay", "netPay", "ytdTaxableIncome", "withholdingPeriod"];
  return !currentRecord && !amounts.some(key => corrections?.[key]) && currentParsed?.verification?.rememberReading === true;
}

async function rememberCurrentStructure({ confirmed = false, autoParsed = false, mappingUpdates = [], rows = [], readingConfirmed = false } = {}) {
  const signals = normalizedSignals(currentParsed?.structureSignals);
  if (signals.length < 3) return null;
  const profiles = await getLearnedProfiles();
  const now = new Date().toISOString();
  const existingIndex = profiles.findIndex(profile => profileSimilarity(signals, profile.signals) >= 0.8);
  let profile;
  if (existingIndex >= 0) {
    const previous = profiles[existingIndex];
    profile = {
      ...previous,
      signals: [...new Set([...(previous.signals || []), ...signals])].sort(),
      observations: Math.max(previous.observations || 0, previous.confirmations || 0) + 1,
      confirmations: (previous.confirmations || 0) + (confirmed ? 1 : 0),
      autoParses: (previous.autoParses || 0) + (autoParsed ? 1 : 0),
      mappings: mergeMappingUpdates(previous.mappings, mappingUpdates),
      rows: sanitizeRowNames([...(previous.rows || []), ...rows]),
      readingConfirmed: previous.readingConfirmed === true || readingConfirmed,
      lastSeenAt: now
    };
    profiles[existingIndex] = profile;
  } else {
    profile = {
      id: profileId(signals).slice(0, 120),
      signals,
      observations: 1,
      confirmations: confirmed ? 1 : 0,
      autoParses: autoParsed ? 1 : 0,
      mappings: sanitizeMappings(mappingUpdates),
      rows: sanitizeRowNames(rows),
      readingConfirmed,
      sourceProfile: currentParsed?.sourceProfile || "learned-local",
      firstSeenAt: now,
      lastSeenAt: now
    };
    profiles.push(profile);
  }
  await setLearnedProfiles(profiles);
  return profile;
}

async function mergeLearnedProfiles(incoming) {
  const profiles = await getLearnedProfiles();
  for (const item of incoming || []) {
    const signals = normalizedSignals(item.signals);
    if (signals.length < 3) continue;
    const i = profiles.findIndex(profile => profileSimilarity(signals, profile.signals) >= 0.8);
    if (i >= 0) {
      profiles[i] = {
        ...profiles[i],
        signals: [...new Set([...(profiles[i].signals || []), ...signals])].sort(),
        observations: Math.max(profiles[i].observations || 0, item.observations || 0),
        confirmations: Math.max(profiles[i].confirmations || 0, item.confirmations || 0),
        autoParses: Math.max(profiles[i].autoParses || 0, item.autoParses || 0),
        mappings: mergeMappingUpdates(profiles[i].mappings, item.mappings),
        rows: sanitizeRowNames([...(profiles[i].rows || []), ...(item.rows || [])]),
        readingConfirmed: profiles[i].readingConfirmed === true || item.readingConfirmed === true,
        lastSeenAt: profiles[i].lastSeenAt || item.lastSeenAt || null
      };
    } else profiles.push(item);
  }
  return setLearnedProfiles(profiles);
}

function refreshRecordNotices(record) {
  const fields = Object.fromEntries(VALUE_KEYS.map(key => [key, { value: record.values?.[key] ?? null }]));
  record.notices = validate(fields);
  return record;
}

function blockingNotices(parsed) {
  return (parsed.notices || []).filter(n => n.level === "blocking");
}

function problemKeys(parsed) {
  const keys = new Set();
  for (const key of requiredFields) {
    const meta = parsed.fields[key];
    if (!meta || meta.value == null || meta.confidence < .95) keys.add(key);
  }
  for (const notice of blockingNotices(parsed)) {
    for (const key of notice.fields || []) keys.add(key);
  }
  for (const key of parsed.verification?.open || []) keys.add(key);
  if (keys.size) for (const key of parsed.reviewKeys || []) keys.add(key);
  return [...keys];
}

function canAutoAccept(parsed) {
  if (parsed.documentType !== "payslip") return false;
  if (blockingNotices(parsed).length || !parsed.verification?.ok) return false;
  return requiredFields.every(key => {
    const meta = parsed.fields[key];
    return meta?.value != null && meta.confidence >= .95;
  });
}

function fieldDisplay(key, value) {
  if (dateFields.has(key)) return fmtDate(value);
  if (moneyFields.has(key)) return fmtMoney(value);
  if (percentFields.has(key)) return value == null ? "–" : `${fmtNumber(value)} %`;
  return value == null ? "–" : fmtNumber(value);
}

function valueOf(record, key) {
  return record?.values?.[key] ?? null;
}

function detectedCategories(record) {
  const tags = [];
  if ((valueOf(record, "overtimeHours") ?? 0) > 0) tags.push(`✓ Ylityö ${fmtNumber(valueOf(record, "overtimeHours"))} h`);
  if ((valueOf(record, "sundayHours") ?? 0) > 0) tags.push(`✓ Sunnuntai ${fmtNumber(valueOf(record, "sundayHours"))} h`);
  if ((valueOf(record, "weeklyRestHours") ?? 0) > 0) tags.push(`✓ Viikkovapaa ${fmtNumber(valueOf(record, "weeklyRestHours"))} h`);
  if ((valueOf(record, "worktimeBankUseHours") ?? 0) !== 0 || (valueOf(record, "worktimeBankAddHours") ?? 0) !== 0) tags.push("✓ Työaikapankki");
  if ((record.payLines?.length || 0) > 0) tags.push(`✓ ${record.payLines.length} palkkariviä`);
  if (!tags.length) tags.push("✓ Ydintiedot");
  return tags;
}

function renderRecordNotices(record) {
  const host = el("resultNotices");
  host.innerHTML = "";
  const notices = (record.notices || []).filter(n => n.level !== "blocking");
  if (!notices.length) {
    host.classList.add("hidden");
    return;
  }
  host.classList.remove("hidden");
  for (const notice of notices) {
    const item = document.createElement("p");
    item.textContent = notice.message;
    host.append(item);
  }
}

function renderSuccess(record, mergedDuplicate = false) {
  currentRecord = record;
  currentPendingRecord = null;
  currentConflict = null;
  currentPendingWasAutoParsed = false;
  el("reviewSection").classList.add("hidden");
  el("unknownSection").classList.add("hidden");
  el("conflictSection")?.classList.add("hidden");
  el("resultSection").classList.remove("hidden");
  el("resultBadge").textContent = mergedDuplicate ? "Päivitetty" : "Tallennettu";

  const state = paymentState(record);
  if (state === "confirmed_future") {
    el("resultTitle").textContent = "Tuleva palkka vahvistettu";
    el("resultSubtitle").textContent = "Palkkalaskelma on saatu ennen maksupäivää. Se kuuluu seurantaan normaalisti.";
  } else if (record.taxYear && record.taxYear !== new Date().getFullYear()) {
    el("resultTitle").textContent = `Palkkalaskelma tallennettu vuodelle ${record.taxYear}`;
    el("resultSubtitle").textContent = "Vanha palkkalaskelma lisättiin oikean vuoden historiaan.";
  } else {
    el("resultTitle").textContent = "Palkkalaskelma tallennettu";
    el("resultSubtitle").textContent = "Tunnistus onnistui varmasti. Voit jatkaa ilman erillistä tarkistusta.";
  }

  const summary = el("resultSummary");
  summary.innerHTML = "";
  const rows = [
    ["Maksupäivä", fmtDate(valueOf(record, "payDate"))],
    ["Brutto", fmtMoney(valueOf(record, "grossPay"))],
    ["Netto", fmtMoney(valueOf(record, "netPay"))],
    ["Vuosikertymä", fmtMoney(valueOf(record, "ytdTaxableIncome"))]
  ];
  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.className = "summary-row";
    const title = document.createElement("span");
    title.textContent = label;
    const amount = document.createElement("strong");
    amount.textContent = value;
    row.append(title, amount);
    summary.append(row);
  }

  const tags = el("detectedTags");
  tags.innerHTML = "";
  for (const label of detectedCategories(record)) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = label;
    tags.append(tag);
  }
  renderRecordNotices(record);
}

// The app must not call a scanned payslip "not a payslip": it could not read it.
function renderUnknown({ hasText = true } = {}) {
  const section = el("unknownSection");
  const texts = hasText
    ? ["EI TUNNISTETTU", "Tämä ei vaikuta palkkalaskelmalta", "Palkkapäivää, bruttoa, nettoa ja vuoden kertymää ei löytynyt riittävän varmasti. En tallenna dokumenttia enkä arvaa puuttuvia tietoja."]
    : ["EI LUETTAVAA TEKSTIÄ", "Tämä PDF on kuva", "Tiedosto on skannattu tai valokuvattu, joten siitä ei saa lukuja. Lataa alkuperäinen PDF palkkajärjestelmästä tai verkkopankista, tai täytä tiedot käsin."];
  [".eyebrow", "h2", ".muted"].forEach((selector, i) => {
    const target = section.querySelector(selector);
    if (target) target.textContent = texts[i];
  });
  section.querySelector(".learning-note")?.classList.toggle("hidden", !hasText);
  batchQueue?.openWorkspace();
  el("resultSection").classList.add("hidden");
  el("reviewSection").classList.add("hidden");
  el("conflictSection")?.classList.add("hidden");
  el("unknownSection").classList.remove("hidden");
  el("status").textContent = "Dokumenttia ei tallennettu.";
}

function currentInputValue(key, parsed) {
  if (currentRecord?.values && Object.prototype.hasOwnProperty.call(currentRecord.values, key)) {
    return currentRecord.values[key];
  }
  return parsed.fields?.[key]?.value ?? null;
}

// The rows of the PDF where the value stands. Only shown, never saved.
function evidenceTexts(parsed, key) {
  const places = [...new Map((parsed.evidence?.[key] || []).map(item => [`${item.page}|${item.text}`, item])).values()].slice(0, 3);
  return places.map(({ page, text }) => `Sivu ${page}: ”${text.length > 90 ? `${text.slice(0, 89)}…` : text}”`);
}

function renderReview(parsed, keys = null, manual = false) {
  batchQueue?.openWorkspace();
  el("resultSection").classList.add("hidden");
  el("unknownSection").classList.add("hidden");
  el("conflictSection")?.classList.add("hidden");
  el("reviewSection").classList.remove("hidden");

  const isPartial = Array.isArray(keys) && keys.length > 0;
  el("reviewEyebrow").textContent = manual ? "KÄSIN TÄYTTÖ" : isPartial ? "TARVITSEN TARKISTUKSEN" : "MUOKKAUS";
  el("reviewTitle").textContent = manual ? "Täytä palkkalaskelman ydintiedot" : isPartial ? "Tarkista vain nämä kohdat" : "Muokkaa tietoja";
  if (manual && currentParsed?.structureSignals?.length >= 3) {
    el("reviewIntro").textContent = "Tämä palkkalaskelman rakenne on uusi. Täytä ydintiedot kerran. Sovellus muistaa vain rakenteen tunnisteet tällä laitteella — ei nimeä, työnantajaa, henkilötunnusta tai PDF:n raakatekstiä. Epävarmat arvot kysytään jatkossakin.";
  } else if (isPartial && parsed.verification?.openRows?.length) {
    const names = [...new Set(parsed.verification.openRows.map(row => `”${row.text.slice(0, 60)}”`))].slice(0, 3).join(", ");
    el("reviewIntro").textContent = `Brutto, vähennykset ja maksettava summa täsmäävät sentilleen. En vain tunnista kaikkia rivejä: ${names}. Jos luvut ovat oikein, paina Tallenna. Muistan rivit seuraavissa laskelmissa.`;
  } else if (isPartial && (parsed.verification?.calculation || parsed.verification?.rememberReading)) {
    el("reviewIntro").textContent = "Vertaa näitä lukuja palkkalaskelmaan. " + (parsed.verification.rememberReading
      ? "Jos ne ovat samat, paina Tallenna. Muistan tämän, enkä kysy samaa seuraavista laskelmista."
      : "Jos ne ovat samat, paina Tallenna. Muuten korjaa väärä luku ensin.");
  } else if (currentLearnedProfile && isPartial) {
    el("reviewIntro").textContent = "Tunnistan tämän aiemmin vahvistetuksi rakenteeksi, mutta nämä arvot jäivät epävarmoiksi. Tarkista vain näkyvät kohdat.";
  } else {
    el("reviewIntro").textContent = manual
      ? "Täytä vähintään maksupäivä, brutto, netto ja vuoden veronalainen kertymä. Muita kenttiä voi lisätä tarvittaessa."
      : isPartial
        ? "Palkkalaskelma tunnistettiin, mutta nämä kohdat tarvitsevat varmistuksen. Korjaus auttaa muistamaan tämän rakenteen paikallisesti. Muita tietoja ei tarvitse käydä läpi."
        : "Muuta vain sitä, mikä on väärin. Käyttäjän korjaus säilytetään parserin alkuperäisen arvon rinnalla.";
  }
  el("showAllButton").classList.toggle("hidden", !isPartial && !manual);

  const visible = isPartial || manual ? new Set(keys || requiredFields) : new Set(Object.keys(fieldLabels));
  const grid = el("reviewGrid");
  grid.innerHTML = "";

  for (const notice of blockingNotices(parsed)) {
    const warning = document.createElement("div");
    warning.className = "inline-warning blocking";
    warning.textContent = notice.message;
    grid.append(warning);
  }

  for (const [key, label] of Object.entries(fieldLabels)) {
    if (!visible.has(key)) continue;
    const meta = parsed.fields?.[key] || { value: null, confidence: 0, source: null };
    const wrapper = document.createElement("label");
    wrapper.className = `review-field ${meta.value == null || (meta.confidence > 0 && meta.confidence < .9) ? "uncertain" : ""}`;
    const title = document.createElement("span");
    title.className = "field-label";
    title.textContent = label;
    const input = document.createElement("input");
    input.dataset.key = key;
    input.type = dateFields.has(key) ? "date" : "text";
    const value = currentInputValue(key, parsed);
    input.value = value ?? "";
    if (!dateFields.has(key)) input.inputMode = "decimal";
    wrapper.append(title, input);
    if (!manual && (meta.value == null || (meta.confidence > 0 && meta.confidence < .9))) {
      const hint = document.createElement("small");
      hint.textContent = Array.isArray(meta.candidates) && meta.candidates.length > 1
        ? `Havaitut vaihtoehdot: ${meta.candidates.map(value => fmtFieldValue(key, value)).join(" / ")}. Vahvista oikea arvo.`
        : meta.value == null && key === "ytdTaxableIncome"
          ? "Laskelmasta ei löytynyt vuoden kertymää. Laske yhteen tämän vuoden bruttopalkat, tämä mukaan lukien."
          : !meta.source ? "Ei tunnistettu" : meta.source === parsed.verification?.reason ? `Tarkista: ${meta.source}.` : `Lähde: ${meta.source}`;
      wrapper.append(hint);
      for (const place of evidenceTexts(parsed, key)) {
        const quote = document.createElement("small");
        quote.className = "review-place";
        quote.textContent = place;
        wrapper.append(quote);
      }
    }
    grid.append(wrapper);
  }
  if (isPartial && parsed.verification?.calculation) grid.prepend(renderCalculation(parsed.verification.calculation));
}

const deductionNames = { withholding: "Ennakonpidätys", pension: "Työeläkemaksu", unemployment: "Työttömyysvakuutus", union: "Jäsenmaksu", other: "Muut vähennykset" };

// Shows how the payslip was added up and which rows were left out, so that the
// difference can be compared with the paper. Only shown, never saved.
function renderCalculation(calculation) {
  const box = document.createElement("section");
  box.className = "review-calculation";
  const title = document.createElement("h3");
  const missing = calculation.gap > 0;
  title.textContent = `Laskelmasta jää selittämättä ${fmtMoney(Math.abs(calculation.gap))}`;
  const about = document.createElement("p");
  about.textContent = missing
    ? "Palkasta on vähennetty enemmän kuin löysin rivejä. Ero ei muuta tallennettavia lukuja."
    : "Löysin vähennyksiä enemmän kuin palkasta puuttuu. Ero ei muuta tallennettavia lukuja.";
  const table = document.createElement("dl");
  const line = (name, amount, className = "") => {
    const row = document.createElement("div");
    row.className = className;
    const term = document.createElement("dt");
    term.textContent = name;
    const value = document.createElement("dd");
    value.textContent = fmtMoney(amount);
    row.append(term, value);
    table.append(row);
  };
  line("Brutto", calculation.gross);
  if (calculation.benefits) line("Luontoisedut", -calculation.benefits);
  if (calculation.allowances) line("Verottomat korvaukset", calculation.allowances);
  for (const { kind, amount } of calculation.deductions) line(deductionNames[kind], -amount);
  line("Näistä jäisi", calculation.paid + calculation.gap, "sum");
  line("Laskelmassa maksetaan", calculation.paid);
  line("Ero", Math.abs(calculation.gap), "gap");
  box.append(title, about, table);
  if (calculation.left.length) {
    const left = document.createElement("p");
    left.className = "review-place";
    left.textContent = `Rivit, joita en laskenut mukaan: ${calculation.left.slice(0, 8).map(row => `”${(row.text ?? row.label).slice(0, 60)}”`).join(", ")}`;
    box.append(left);
  }
  return box;
}

function collectEditedValues() {
  const edited = {};
  for (const input of document.querySelectorAll("#reviewGrid input[data-key]")) {
    const key = input.dataset.key;
    if (dateFields.has(key)) edited[key] = input.value || null;
    else edited[key] = input.value.trim() === "" ? null : Number(input.value.replace(/\s/g, "").replace(",", "."));
  }
  return edited;
}

function makeManualParsed() {
  const fields = {};
  for (const key of VALUE_KEYS) fields[key] = { value: null, confidence: 0, source: "Käsin syötetty" };
  return {
    documentType: "payslip",
    parserVersion: "manual-0.3",
    sourceProfile: "manual-entry",
    fields,
    payLines: [],
    overallConfidence: 0,
    notices: []
  };
}

function taxStatus(record) {
  const taxLimit = valueOf(record, "taxLimit");
  const accumulated = valueOf(record, "taxCardAccumulatedIncome");
  if (taxLimit == null) return { light: "neutral", text: "Tulorajaa ei löytynyt" };
  if (accumulated == null) return { light: "neutral", text: "Verokortin kertymä puuttuu" };
  const ratio = accumulated / taxLimit;
  if (ratio > 1) return { light: "red", text: "Tuloraja ylitetty" };
  if (ratio >= .9) return { light: "yellow", text: "Tuloraja lähestyy" };
  return { light: "green", text: "Tuloraja kunnossa" };
}

function sortByPayDate(records, direction = 1) {
  return [...records].sort((a, b) => ((valueOf(a, "payDate") || "").localeCompare(valueOf(b, "payDate") || "")) * direction);
}

function availableYears(records) {
  return [...new Set(records.map(r => r.taxYear).filter(Boolean))].sort((a, b) => b - a);
}

function syncYearSelectors(records) {
  const years = availableYears(records);
  if (!selectedYear || !years.includes(selectedYear)) selectedYear = years[0] ?? new Date().getFullYear();
  for (const id of ["dashboardYear", "historyYear", "analysisYear"]) {
    const select = el(id);
    select.innerHTML = "";
    if (!years.length) {
      const option = document.createElement("option");
      option.value = String(selectedYear);
      option.textContent = String(selectedYear);
      select.append(option);
      continue;
    }
    for (const year of years) {
      const option = document.createElement("option");
      option.value = String(year);
      option.textContent = String(year);
      option.selected = year === selectedYear;
      select.append(option);
    }
  }
}

// Planner runs as a same-origin, non-persistent experiment inside the Beta.
// Source records stay in the browser; only the Palkka backup's structured fields
// are passed in memory. Never write the planner suggestions into payroll records.
let plannerRecords = null;
let plannerReady = false;
function syncPlannerHistory() {
  const frame = el('plannerFrame');
  if (!frame || !plannerRecords || !plannerReady || !frame.contentWindow) return;
  frame.contentWindow.postMessage({ type: 'palkka:planner:prefill', backup: makeBackup(plannerRecords, {incomeSources}) }, location.origin);
  const note = el('plannerSyncStatus');
  if (note) note.textContent = plannerRecords.length
    ? `Historiasta saatavilla ${plannerRecords.filter(r => r.kind !== 'forecast').length} tietuetta. Ehdotukset näkyvät alla ja ovat muokattavissa.`
    : 'Historiaa ei vielä ole. Suunnittelijaa voi käyttää esimerkkiluvuilla.';
}
function initPlannerBridge() {
  const frame = el('plannerFrame');
  if (!frame) return;
  let boundDocument, plannerObserver;
  const loaded = () => {
    const doc = frame.contentDocument;
    if (doc && doc === boundDocument) return;
    boundDocument = null;
    plannerObserver?.disconnect();
    plannerReady = false;
    if (doc?.URL === "about:blank") return;
    const content = doc?.querySelector(".shell");
    if (!content || doc.location.origin !== location.origin ||
        (frame.hasAttribute("data-retail-planner") && doc.documentElement.dataset.retailPlanner !== "ready")) {
      el("plannerSyncStatus").textContent = "Laskurin lataus epäonnistui.";
      return;
    }
    boundDocument = doc;
    plannerReady = true;
    // The documentElement scrollHeight includes the iframe viewport itself.
    // Resizing from that value creates a +12px feedback loop on some mobiles,
    // potentially growing the frame until the Android renderer crashes.
    // Measure the planner's actual content box, independent of viewport height.
    const resize = () => {
      if (!content?.isConnected) return;
      const next = Math.ceil(content.getBoundingClientRect().bottom + (doc.defaultView?.scrollY || 0) + 12);
      if (Number.isFinite(next) && next > 200 && next < 25000 &&
          Math.abs(frame.getBoundingClientRect().height - next) > 6) {
        frame.style.height = next + "px";
      }
    };
    resize();
    if (content && 'ResizeObserver' in window) {
      plannerObserver = new ResizeObserver(resize);
      plannerObserver.observe(content);
    }
    syncPlannerHistory();
  };
  frame.addEventListener('load', loaded);
  if (frame.contentDocument?.readyState === 'complete') loaded();
}

// Beta-only year progress: no implied tax forecast from partial payslips.
// User-owned values live in existing local IndexedDB settings, keyed by year.
let yearProgressLoadedYear = null;
let yearProgressRecords = [];
const progressKey = (year, kind) => "beta:year-progress:v1:" + year + ":" + kind;
async function loadYearProgressValues() {
  const goal = document.getElementById("yearGrossGoal");
  if (!goal || yearProgressLoadedYear === selectedYear) return;
  const year = selectedYear;
  const [storedGoal, storedForecast] = await Promise.all([
    getSetting(progressKey(year, "goal")), getSetting(progressKey(year, "forecast"))
  ]);
  if (selectedYear !== year) return;
  goal.value = storedGoal == null ? "" : String(storedGoal);
  el("yearGrossForecast").value = storedForecast == null ? "" : String(storedForecast);
  yearProgressLoadedYear = year;
}
function readYearProgressNumber(id) {
  const field = document.getElementById(id);
  if (!field || field.value.trim() === "") return null;
  const n = Number(field.value);
  return Number.isFinite(n) && n > 0 && n <= 1000000 ? n : null;
}
function renderBetaYearProgress(records) {
  const headline = document.getElementById("yearProgressHeadline");
  if (!headline) return;
  const info = buildYearAnalysis(records, selectedYear);
  const goal = readYearProgressNumber("yearGrossGoal");
  const forecast = readYearProgressNumber("yearGrossForecast");
  // A duplicate/contradictory pay-period record disqualifies this YTD snapshot.
  const actual = info.sourceScope.comparable && info.conflictingRecords === 0 && info.payslips > 0 &&
    typeof info.latestYtd === "number" && Number.isFinite(info.latestYtd) &&
    info.latestYtd >= 0 ? info.latestYtd : null;
  const status = el("yearProgressStatus"), comparison = el("yearProgressCompare");
  const fill = el("yearProgressFill");
  fill.style.width = goal && actual !== null ? Math.min(100,actual/goal*100) + "%" : "0%";
  if (goal === null) {
    headline.textContent = "Aseta oma tulotavoite";
    status.textContent = actual === null ? "Ei luotettavaa veronalaista vuosikertymää." :
      "Kertyneet veronalaiset ansiot " + fmtMoney(actual) + " (palkkalaskelman vuosikertymä).";
  } else if (actual === null) {
    headline.textContent = "Tavoite " + fmtMoney(goal);
    status.textContent = info.conflictingRecords ? "Ristiriitaiset palkkatiedot: toteumaa ei verrata tavoitteeseen." :
      "Toteuma puuttuu. Tavoite " + fmtMoney(goal) + " on asetettu vuodelle " + selectedYear + ".";
  } else {
    headline.textContent = fmtMoney(actual) + " / " + fmtMoney(goal);
    const difference = goal - actual;
    status.textContent = difference >= 0
      ? "Palkkalaskelman vuosikertymä " + fmtMoney(actual) + ". Tavoitteesta jäljellä " + fmtMoney(difference) + "."
      : "Palkkalaskelman vuosikertymä " + fmtMoney(actual) + ". Oma tavoite ylittynyt " + fmtMoney(-difference) + ".";
  }
  if (!info.sourceScope.comparable && info.payslips && !info.conflictingRecords)
    status.textContent = "Koko vuoden kertymä on vahvistamatta. Tuotu brutto yhteensä " + fmtMoney(info.totalGross) + ".";
  if (forecast === null) comparison.textContent = "Koko vuoden ennuste: ei asetettu. Emme arvaa puuttuvien kuukausien tuloja.";
  else if (goal === null) comparison.textContent = "Oma koko vuoden bruttoarvio " + fmtMoney(forecast) + ". Aseta myös tavoite vertailua varten.";
  else {
    const diff = forecast - goal;
    comparison.textContent = "Oma koko vuoden bruttoarvio " + fmtMoney(forecast) +
      (diff < 0 ? " · " + fmtMoney(-diff) + " alle tavoitteen." : diff > 0
        ? " · " + fmtMoney(diff) + " yli tavoitteen." : " · täsmää tavoitteeseen.");
  }
}
function initBetaYearProgress() {
  if (!document.getElementById("yearGrossGoal")) return;
  for (const [id, kind] of [["yearGrossGoal","goal"],["yearGrossForecast","forecast"]]) {
    const field = el(id);
    field.addEventListener("input", () => renderBetaYearProgress(yearProgressRecords));
    field.addEventListener("change", async () => {
      const raw = field.value.trim();
      const parsed = raw === "" ? null : Number(raw);
      if (parsed !== null && (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1000000)) {
        field.setCustomValidity("Syötä positiivinen euroarvo, enintään 1 000 000.");
        field.reportValidity();
        return;
      }
      field.setCustomValidity("");
      await setSetting(progressKey(selectedYear, kind), parsed === null ? null : String(parsed));
    });
  }
}


function renderIncomeSourceDiagnostics(records) {
  // This is evidence, not a cross-payer YTD calculation.
  const card = document.getElementById("taxCardProgress");
  if (!card) return;
  let details = document.getElementById("incomeSourceDiagnostics");
  if (!details) {
    details = document.createElement("details");
    details.id = "incomeSourceDiagnostics";
    details.className = "beta-source-diagnostics";
    const summary = document.createElement("summary");
    summary.textContent = "Kertymän tietolähteet ja tarkistettavat kohdat";
    details.append(summary, document.createElement("div"));
    card.append(details);
  }
  const host = details.querySelector("div");
  host.replaceChildren();
  const evidence = buildIncomeSourceDiagnostics(records, selectedYear);
  const status = document.createElement("p");
  status.textContent = evidence.recordCount
    ? evidence.conflictCount + " ristiriitaista · " + evidence.unspecifiedCount +
      " ilman tulolähdettä. Näytetyt kertymät ovat yksittäisten laskelmien havaintoja."
    : "Valitulta vuodelta ei ole vielä palkkalaskelmia.";
  host.append(status);
  if (evidence.multipleSources) {
    const warning = document.createElement("p");
    warning.className = "source-diagnostics-warning";
    warning.textContent = "Usean työnantajan vuosi- tai korttikertymiä ei voi laskea yhteen koko verokortin käytöksi.";
    host.append(warning);
  }
  for (const source of evidence.sources) {
    const section = document.createElement("section");
    section.className = "source-diagnostics-row";
    const label = document.createElement("strong");
    label.textContent = sourceName(source.incomeSourceId) +
      " · " + source.confirmedCount + " vahvistettua / " + source.recordCount + " laskelmaa";
    section.append(label);
    if (source.lastPayDate) {
      const observation = document.createElement("p");
      const values = [
        "Viimeisin vahvistettu " + fmtDate(source.lastPayDate),
        "Palkkalaskelman vuosikertymä " + fmtMoney(source.ytdObservation),
        "Kortin kertymähavainto " + fmtMoney(source.cardObservation),
        "Tulorajahavainto " + fmtMoney(source.taxLimitObservation)
      ];
      observation.textContent = values.join(" · ");
      section.append(observation);
    }
    if (source.issues.length) {
      const warning = document.createElement("p");
      warning.className = "source-diagnostics-warning";
      warning.textContent = "Tarkistettava: " + source.issues.join("; ") + ".";
      section.append(warning);
    } else {
      const note = document.createElement("p");
      note.textContent = "Yksittäisen maksajan havainto, ei vahvistus koko vuoden verokorttitilanteesta.";
      section.append(note);
    }
    host.append(section);
  }
}

async function renderAll() {
  const records = nameRows(await getAllRecords(), await getRowNames());
  await populateIncomeSources();
  plannerRecords = records;
  syncPlannerHistory();
  syncYearSelectors(records);
  await loadYearProgressValues();
  yearProgressRecords = records;
  renderDashboard(records);
  renderIncomeSourceDiagnostics(records);
  if (document.getElementById("ledgerOpening")) document.dispatchEvent(new CustomEvent("compact-payments", { detail: { records, year: selectedYear, sourceName } }));
  renderBetaYearProgress(records);
  renderAnalysis(records);
  renderInsightsUi(records, selectedYear);
  await renderScenarioUi(records, selectedYear);
  renderHistory(records);
  renderDataSummary(records);
  await renderLearnedProfileSummary();
}

// A small, optional Beta-only visual: observed monthly net payments by pay date.
// Uses the same conflict-excluding analytics as the full analysis tab. No forecast
// records, interpolation, zeros for missing months, or private record transfer.
function renderBetaDashboardTrend(records) {
  const wrap = document.getElementById("dashboardMiniChartWrap");
  if (!wrap) return;
  const host = document.getElementById("dashboardMiniChart");
  const scope = document.getElementById("dashboardMiniChartScope");
  const caution = document.getElementById("dashboardMiniChartCaution");
  host.replaceChildren();
  wrap.hidden = true;
  const year = buildYearAnalysis(records, selectedYear);
  const observed = year.months.filter(m => m.payslips > 0 &&
    m.conflictingRecords === 0 && typeof m.net === "number" &&
    Number.isFinite(m.net) && m.net >= 0).slice(-6);
  if (observed.length < 2) return;
  const excluded = year.months.some(m => m.conflictingRecords > 0);
  caution.hidden = !excluded;
  caution.textContent = excluded ? "Ristiriitaiset maksukuukaudet jätetty pois." : "";
  scope.textContent = observed.length + " kk · vain tallennetut";
  const ns = "http://www.w3.org/2000/svg";
  const node = (tag, attrs = {}) => {
    const n = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) n.setAttribute(key, String(value));
    return n;
  };
  const svg = node("svg", {
    viewBox: "0 0 320 108", preserveAspectRatio: "xMidYMid meet",
    role: "img", "aria-label": "Tallennetut nettopalkat maksukuukausittain (maksupäivien määrä voi vaihdella): " +
      observed.map(m => m.label + " " + fmtMoney(m.net)).join(", ")
  });
  const max = Math.max(1, ...observed.map(m => m.net));
  svg.append(node("line", { x1: 6, y1: 84, x2: 314, y2: 84,
    stroke: "rgba(148,163,184,.38)", "stroke-width": 1 }));
  observed.forEach((month, index) => {
    const x = 12 + (index + .5) * 296 / observed.length;
    const height = Math.max(1, 65 * month.net / max);
    const bar = node("rect", {
      x: x - Math.min(18, 92 / observed.length),
      y: 84 - height, width: Math.min(36, 184 / observed.length),
      height, rx: 4, fill: "#72b7f6"
    });
    const title = node("title");
    title.textContent = month.label + ": " + fmtMoney(month.net) + " nettoa, maksupäivän mukaan";
    bar.append(title);
    svg.append(bar);
    const label = node("text", {
      x, y: 100, fill: "#aab4ca", "text-anchor": "middle", "font-size": 11
    });
    label.textContent = month.label;
    svg.append(label);
  });
  host.append(svg);
  wrap.hidden = false;
}

// The Beta card shows current card progress independently of the user's own annual goal.
function renderTaxCardProgress(records, latest, ambiguous) {
  const host = document.getElementById("taxCardProgress");
  if (!host) return;
  const summary = forecastTaxCardLimit(records, selectedYear);
  const valid = Boolean(latest) && !ambiguous && summary.valid;
  host.classList.toggle("is-unavailable", !valid);
  const track = el("taxCardTrack");
  const fill = el("taxCardFill");
  const pct = el("taxCardPercent");
  const amount = el("taxCardRemaining");
  const eta = el("taxCardEstimate");
  const detail = el("taxCardEstimateNote");
  if (!valid) {
    pct.textContent = "–";
    amount.textContent = "Ei luotettavaa kertymää";
    eta.textContent = !summary.valid && summary.estimate ? summary.estimate : ambiguous ? "Ristiriitainen palkkalaskelma – tarkista historia." : "Ei vielä ennustetta.";
    detail.textContent = "Tarvitaan viimeisimmältä palkkalaskelmalta sekä verokortin tuloraja että kortin oma kertymä.";
    track.removeAttribute("aria-valuenow");
    fill.style.width = "0%";
    fill.className = "";
    return;
  }
  const used = Math.max(0, summary.percent);
  pct.textContent = fmtNumber(used) + " %";
  amount.textContent = "Jäljellä " + fmtMoney(summary.remaining);
  eta.textContent = summary.estimate;
  detail.textContent = summary.caveat;
  track.setAttribute("aria-valuenow", String(Math.min(100, used)));
  track.setAttribute("aria-valuetext", fmtNumber(used) + " prosenttia verokortin tulorajasta käytetty");
  fill.style.width = Math.min(100, used) + "%";
  fill.className = used >= 100 ? "at-limit" : used >= 90 ? "near-limit" : "";
}

function renderDashboard(records) {
  // Beta ignores forecast records in this card. The original production view
  // retains its existing source selection until separately audited.
  const secondaryDash = document.getElementById("dashboardDetails");
  const projection = projectPayroll(records);
  const yearRecords = projection.active.filter(r => r.taxYear === selectedYear);
  const unresolved = projection.unresolved.some(r => !r.taxYear || r.taxYear === selectedYear);
  const latest = sortByPayDate(yearRecords).at(-1);
  const dash = el("dashboard");
  dash.replaceChildren();
  secondaryDash?.replaceChildren();
  const betaPrimary = secondaryDash
    ? new Set(["Netto", "Veronalainen vuosikertymä"])
    : null;
  const overall = el("overallLight");
  renderBetaDashboardTrend(records);
  const morePanel = document.getElementById("dashboardMore");
  if (morePanel) morePanel.hidden = !latest;

  if (!latest) {
    el("dashboardNote").hidden = false;
    overall.className = "light neutral";
    overall.textContent = "–";
    el("dashboardNote").textContent = unresolved ? "Historiassa on ratkaisemattomia palkkatietoja. Tarkista ne ennen laskentaa." : `Vuodelta ${selectedYear} ei ole vielä palkkalaskelmia.`;
    renderTaxCardProgress(records, null, false);
    const context = document.getElementById("taxCardContext");
    if (context) context.textContent = "Verokortin tietoja ei voi päätellä ilman palkkalaskelmaa. Oma vuositavoite on erillinen tieto.";
    return;
  }

  const lastDate = valueOf(latest, "payDate");
  const onLastDate = yearRecords.filter(row => valueOf(row, "payDate") === lastDate);
  // An unrelated earlier conflict must not hide the most recent unambiguous payment.
  const paidOnLastDate = key => onLastDate.some(row => !Number.isFinite(valueOf(row, key))) ? null :
    onLastDate.reduce((sum, row) => sum + Math.round(valueOf(row, key) * 100), 0) / 100;
  const multipleSources = incomeScope(yearRecords).multiple;
  const ambiguous = multipleSources || unresolved || onLastDate.length > 1;
  const limit = valueOf(latest, "taxLimit");
  const accumulated = valueOf(latest, "taxCardAccumulatedIncome");
  const cardKnown = !ambiguous && typeof limit === "number" && Number.isFinite(limit) && limit > 0 &&
    typeof accumulated === "number" && Number.isFinite(accumulated) && accumulated >= 0;
  renderTaxCardProgress(records, latest, ambiguous);
  const status = unresolved ? {light:"neutral",text:"Historiassa on ratkaisemattomia palkkatapahtumia"}
    : multipleSources ? {light:"neutral",text:"Tulolähteiden kertymät näkyvät Historiassa"}
    : onLastDate.length > 1 ? {light:"neutral",text:"Samana päivänä useita vahvistettuja maksuja"}
    : taxStatus(latest);
  overall.className = `light ${status.light}`;
  overall.textContent = status.light === "neutral" ? "–" : "●";

  const remaining = secondaryDash
    ? (cardKnown ? limit - accumulated : null)
    : !ambiguous && limit != null && accumulated != null ? limit - accumulated : null;
  const cardContext = document.getElementById("taxCardContext");
  if (cardContext) {
    const prior = yearRecords.filter(r => r !== latest && valueOf(r, "payDate") < lastDate);
    // Do not compare naturally increasing card accumulation. Only compare
    // explicitly observed limit and tax-rate fields, when both values exist.
    const altered = prior.some(r => ["taxLimit","taxRate","additionalRate"].some(key => {
      const before = valueOf(r,key), after = valueOf(latest,key);
      return typeof before==="number" && Number.isFinite(before) &&
        typeof after==="number" && Number.isFinite(after) && Math.abs(before-after)>.005;
    }));
    cardContext.textContent = multipleSources ? "Tulolähteillä on omat kertymät. Koko vuoden verokorttitilanne vaatii vahvistuksen." : ambiguous
      ? "Saman palkkakauden tietueissa on ristiriita. Kortin tulorajamarginaalia ei näytetä ennen Historian tarkistusta."
      : !cardKnown
      ? "Viimeisimmästä palkkalaskelmasta puuttuu luotettava verokortin tuloraja tai kertymä. Tarkista voimassa oleva kortti OmaVerosta."
      : altered
      ? "Palkkalaskelmissa on eri verokortin tuloraja tai prosentti. Näytetään vain viimeisimmän laskelman ("+fmtDate(lastDate)+") kortin marginaali — vanhoja rajoja ei lasketa yhteen. Vahvista ajantasainen koko vuoden tuloraja OmaVerosta."
      : "Verokortin luvut ovat viimeisimmästä palkkalaskelmasta ("+fmtDate(lastDate)+"), eivät vahvistus tämän päivän kortista tai koko vuoden ansiorajasta. Tarkista OmaVerosta.";
  }
  const metrics = [
    ["Viimeisin maksupäivä", fmtDate(valueOf(latest, "payDate"))],
    ["Brutto", fmtMoney(paidOnLastDate("grossPay"))],
    ["Netto", fmtMoney(paidOnLastDate("netPay"))],
    ["Veronalainen vuosikertymä", fmtMoney(ambiguous ? null : valueOf(latest, "ytdTaxableIncome"))],
    ["Verokortin kertymä", fmtMoney(!cardKnown ? null : valueOf(latest, "taxCardAccumulatedIncome"))],
    ["Tuloraja", fmtMoney(!cardKnown ? null : valueOf(latest, "taxLimit"))],
    ["Tulorajaa jäljellä", fmtMoney(remaining)],
    ["OT viime jaksolla", `${fmtNumber(valueOf(latest, "overtimeHours"))} h`]
  ];
  // Keep the most useful pair visible first on phone: recent net and remaining
  // tax-card margin. All other original metrics remain accessible on one tap.
  // One distinct question per Beta surface. Verokortin remaining balance, percentage
  // and forecast are all in the dedicated tax-card panel, never duplicated in KPIs.
  // Production retains all of its original metrics until separately audited.
  const primaryOrder = ["Netto", "Veronalainen vuosikertymä"];
  const betaSecondaryOrder = ["Brutto", "OT viime jaksolla"];
  const betaSecondary = betaSecondaryOrder
    .map(label => metrics.find(row => row[0] === label))
    .filter(([label]) => label !== "OT viime jaksolla" ||
      (typeof valueOf(latest, "overtimeHours") === "number" &&
       Number.isFinite(valueOf(latest, "overtimeHours"))));
  const visibleMetrics = betaPrimary
    ? [...primaryOrder.map(label => metrics.find(row => row[0] === label)), ...betaSecondary]
    : metrics;
  for (const [label, value] of visibleMetrics) {
    const box = document.createElement("div");
    box.className = "metric";
    const name = document.createElement("span");
    name.textContent = secondaryDash
      ? ({Netto:onLastDate.length > 1 ? "Vahvistetut maksut yhteensä" : unresolved ? "Viimeisin vahvistettu nettopalkka" : "Viimeisin nettopalkka", "Veronalainen vuosikertymä":"Veronalainen kertymä",
          Brutto:onLastDate.length > 1 ? "Maksupäivän brutto yhteensä" : "Viimeisin bruttopalkka", "OT viime jaksolla":"Ylityöt viime jaksolla"})[label] || label
      : label;
    const amount = document.createElement("strong");
    amount.textContent = value;
    box.append(name, amount);
    if (secondaryDash && label === "Netto") {
      const caption = document.createElement("small");
      caption.className = "metric-caption";
      caption.textContent = "Maksupäivä " + fmtDate(lastDate);
      if (document.getElementById("ledgerOpening")) {
        const sources = [...new Set(onLastDate.map(r => sourceName(r.incomeSourceId)))];
        caption.textContent += " · " + sources.join(", ");
        if (paymentState(latest) === "confirmed_future") caption.textContent += " · Vahvistettu tuleva";
      }
      box.append(caption);
    }
    (betaPrimary && !betaPrimary.has(label) ? secondaryDash : dash).append(box);
  }

  const state = paymentState(latest);
  const stateText = state === "confirmed_future" ? " Viimeisin laskelma on vahvistettu tuleva palkka." : "";
  el("dashboardNote").textContent = secondaryDash
    ? (unresolved ? `${status.text}. Viimeisin vahvistettu maksu näkyy, mutta verokortin kertymää ei arvioida.${stateText}` : `${status.text} (viimeisin palkkalaskelma).${stateText}`)
    : `${status.text}. Tulorajaa verrataan vain verokortin omaan kertymään.${stateText}`;
  // The green tax-card status is already communicated by the percentage and
  // remaining amount. Keep non-green warnings and future-payment provenance.
  el("dashboardNote").hidden = Boolean(secondaryDash) &&
    status.light === "green" && !stateText;
}


function renderAnalysis(records) {
  const info = buildYearAnalysis(records, selectedYear);
  const metrics = el("analysisMetrics");
  metrics.replaceChildren();
  function metric(label, value) {
    const box = document.createElement("div");
    box.className = "metric";
    const title = document.createElement("span");
    title.textContent = label;
    const amount = document.createElement("strong");
    amount.textContent = value;
    box.append(title, amount);
    metrics.append(box);
  }
  const warning = info.conflictingRecords
    ? `Huomio: ${info.conflictingRecords} ristiriitaista tietuetta ei lasketa yhteissummiin. Tarkista ne Historiasta.`
    : "Mukana vain tallennetut laskelmat, ei arvioita puuttuvilta kuukausilta.";
  el("analysisNote").textContent = info.payslips
    ? `${info.payslips} palkkalaskelmaa. ${warning}`
    : "Ei tallennettuja palkkalaskelmia valitulle vuodelle.";
  const betaOverview = Boolean(document.getElementById("dashboardDetails"));
  const overtime = info.overtime;
  if (betaOverview) {
    // Never place the sum of imported gross payslips next to the payroll-system
    // YTD snapshot: their coverage differs even when their values look similar.
    metric("Tallennettujen netot yhteensä", fmtMoney(info.totalNet));
    if (overtime.recordsWithHours) {
      metric("Kirjatut ylityötunnit", `${fmtNumber(overtime.knownHours)} h${overtime.complete ? "" : " · osittainen"}`);
    }
  } else {
    metric("Tallennettujen laskelmien brutto", fmtMoney(info.totalGross));
    metric("Tallennettujen laskelmien netto", fmtMoney(info.totalNet));
    metric("Viimeisimmän laskelman vuosikertymä", fmtMoney(info.latestYtd));
    metric("Maksetut ylityötunnit / kirjattu", overtime.recordsWithHours
      ? `${fmtNumber(overtime.knownHours)} h ${overtime.complete ? "" : "(osittainen)"}`
      : "Ei tietoa");
  }
  // Latest evidenced payroll deduction share, matching the four codes used
  // by the planner's history suggestions. Not a personal tax rate or annual
  // average; never infer it from gross-minus-net or missing codes.
  const deduction = info.deductions;
  metric("Muut palkkavähennykset · havaittu",
    deduction.latestRate === null ? "–" :
      deduction.latestRate.toLocaleString("fi-FI", {
        minimumFractionDigits: 2, maximumFractionDigits: 2
      }) + " %");
  const deductionNote = document.createElement("p");
  deductionNote.className = "muted analysis-deductions-note";
  if (deduction.blockedByConflicts) {
    deductionNote.textContent = "Vähennysosuutta ei näytetä ristiriitaisesta palkkahistoriasta.";
  } else if (deduction.latestRate === null) {
    deductionNote.textContent = "Valitun vuoden laskelmilta ei löytynyt sekä eläke- että työttömyysvakuutusmaksua.";
  } else {
    const payDate = deduction.latestPayDate?.split("-").reverse().join(".") || "–";
    const source = deduction.incomeSourceId
      ? " · " + sourceName(deduction.incomeSourceId) : "";
    deductionNote.textContent = "Viimeisin tunnistettu laskelma " + payDate + source +
      ". Eläke-, työttömyysvakuutus-, jäsen- ja sairausvakuutusmaksut yhteensä suhteessa bruttoon. " +
      "Ei koko vuoden keskiarvo eikä veroprosentti. " +
      "Havaintoja " + deduction.supportedPayslips + "/" + deduction.reviewedPayslips + ".";
  }
  metrics.append(deductionNote);

  const coverage = document.createElement("p");
  coverage.className = "muted analysis-coverage";
  coverage.textContent = `Ylityötietoa ${overtime.recordsWithHours}/${overtime.recordsTotal - overtime.excludedConflicts} yksiselitteisestä laskelmasta.`
    + (overtime.complete ? "" : " Puuttuva tieto ei ole nolla.");
  metrics.append(coverage);

  const host = el("monthlyChart");
  host.replaceChildren();
  const validMonths = info.months.filter(m => m.payslips > 0);
  if (!validMonths.length) {
    host.textContent = "Ei kuukausitietoja.";
    return;
  }
  const max = Math.max(1, ...validMonths.map(m => Math.max(m.gross || 0, m.net || 0)));
  for (const month of validMonths) {
    const row = document.createElement("div");
    row.className = "chart-row";
    const monthLabel = document.createElement("span");
    monthLabel.className = "chart-month-label";
    monthLabel.textContent = month.label;
    const bars = document.createElement("div");
    bars.className = "chart-bars";
    const amount = document.createElement("span");
    amount.className = "chart-amount";
    if (!month.complete) {
      bars.textContent = "Tarkistettavaa";
      amount.textContent = "–";
    } else {
      for (const [kind, value] of [["gross", month.gross], ["net", month.net]]) {
        const bar = document.createElement("div");
        bar.className = `chart-bar chart-bar-${kind}`;
        bar.style.width = `${Math.max(0, Math.min(100, value / max * 100))}%`;
        bar.title = `${kind === "gross" ? "Brutto" : "Netto"}: ${fmtMoney(value)}`;
        bars.append(bar);
      }
      amount.textContent = fmtMoney(month.net);
    }
    row.append(monthLabel, bars, amount);
    host.append(row);
  }
}

// Retail: payments of one month under one heading. The sum covers realized,
// unambiguous payments only, like the calendar does.
function historyMonthHeading(month, paid) {
  const heading = document.createElement("div");
  heading.className = "retail-history-month";
  const title = document.createElement("h3");
  title.textContent = month
    ? new Intl.DateTimeFormat("fi-FI", { month: "long", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z"))
    : "Maksupäivä puuttuu";
  const rows = month ? paid.filter(row => row.values.payDate.startsWith(month + "-")) : [];
  const sum = document.createElement("span");
  if (rows.length && rows.every(row => Number.isFinite(row.values.netPay))) {
    sum.textContent = "Netto " + fmtMoney(rows.reduce((total, row) => total + Math.round(row.values.netPay * 100), 0) / 100);
  }
  heading.append(title, sum);
  return heading;
}

function renderHistory(records) {
  const host = el("history");
  const projection = projectPayroll(records);
  const yearRecords = records.filter(r => r.taxYear === selectedYear || !r.taxYear);
  host.replaceChildren();
  const calendar = document.getElementById("ledgerCalendar");
  const paid = calendar ? projection.active.filter(r => paymentState(r) === "realized") : [];
  const updateCalendar = () => calendar.dispatchEvent(new CustomEvent("ledger-render", { detail: { active: paid, unresolved: projection.unresolved, selectedYear, history: host } }));
  if (!yearRecords.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = `Ei tallennettuja laskelmia vuodelta ${selectedYear}.`;
    host.append(empty);
    if (calendar) updateCalendar();
    return;
  }

  // Source recovery is Beta-only: do not alter the published main/QA layout.
  const missing = yearRecords.filter(row => projection.visible.includes(row) &&
    row.kind !== "forecast" && !row.incomeSourceId);
  const conflicts = yearRecords.filter(row => projection.unresolved.includes(row));
  for (const id of [...selectedMissingSources]) if (!missing.some(row => row.id === id)) selectedMissingSources.delete(id);
  let refreshSelectedCount = () => {};
  if (document.getElementById("ledgerOpening") && (missing.length || conflicts.length)) {
    const panel = document.createElement("section");
    panel.className = "history-recovery";
    panel.setAttribute("aria-label", "Palkkahistorian tarkistaminen");
    const title = document.createElement("strong");
    title.textContent = "Historian tarkistaminen";
    const counts = document.createElement("p");
    counts.textContent = conflicts.length + " ratkaisemattomaksi merkittyä · " +
      missing.length + " ilman tulolähdettä";
    const explanation = document.createElement("p");
    explanation.textContent = "Puuttuva lähde ei yksin poista palkkaa laskennasta. Ristiriitaiset maksut eivät sisälly yhteissummiin ennen erillistä vahvistusta.";
    panel.append(title, counts, explanation);
    if (missing.length) {
      const choices = document.createElement("div");
      choices.className = "history-recovery-controls";
      const label = document.createElement("label");
      label.textContent = "Valituille laskelmille vahvistettava tulolähde";
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Historian tulolähde");
      select.append(new Option("Valitse tulolähde", ""));
      for (const source of incomeSources) select.add(new Option(source.name, source.id));
      label.append(select);
      const all = document.createElement("button");
      all.type = "button"; all.textContent = "Valitse tämän vuoden lähteettömät";
      all.onclick = () => {
        missing.forEach(row => selectedMissingSources.add(row.id));
        for (const check of host.querySelectorAll(".history-source-choice")) check.checked = true;
        refreshSelectedCount();
      };
      const clear = document.createElement("button");
      clear.type = "button"; clear.textContent = "Tyhjennä valinnat";
      clear.onclick = () => {
        selectedMissingSources.clear();
        for (const check of host.querySelectorAll(".history-source-choice")) check.checked = false;
        refreshSelectedCount();
      };
      const commit = document.createElement("button");
      commit.type = "button"; commit.textContent = "Vahvista tulolähde valituille";
      const selectedCount = document.createElement("span");
      selectedCount.className = "history-recovery-count";
      refreshSelectedCount = () => {
        const count = missing.filter(row => selectedMissingSources.has(row.id)).length;
        selectedCount.textContent = count + " laskelmaa valittu";
        commit.disabled = count === 0 || !select.value;
      };
      select.onchange = refreshSelectedCount;
      commit.onclick = async () => {
        const chosen = missing.filter(row => selectedMissingSources.has(row.id));
        if (!chosen.length || !select.value) return;
        const labelName = sourceName(select.value);
        const preview = chosen.slice(0, 8).map(row => fmtDate(row.values.payDate) +
          " · " + fmtMoney(row.values.netPay)).join("\n");
        if (!confirm("Vahvistetaanko tulolähde " + labelName + " " + chosen.length +
          " laskelmalle?\n\n" + preview +
          (chosen.length > 8 ? "\n... ja " + (chosen.length - 8) + " muuta." : "") +
          "\n\nTämä EI ratkaise mahdollisia päällekkäisiä palkkatapahtumia. Muut lähteet pitää käsitellä erikseen.")) return;
        commit.disabled = true;
        try {
          await assignMissingIncomeSources(chosen.map(row => row.id), select.value, chosen);
          selectedMissingSources.clear();
          await renderAll();
          el("backupStatus").textContent = "Tulolähde tallennettiin " + chosen.length +
            " aiempaan palkkalaskelmaan. Alkuperäiset versiot säilyvät historiassa.";
        } catch (error) {
          alert("Tulolähdettä ei muutettu: " + error.message);
          await renderAll();
        }
      };
      const create = document.createElement("button");
      create.type = "button"; create.textContent = "Luo uusi tulolähde";
      create.onclick = () => {
        setView("tracking");
        const details = document.querySelector(".beta-pdf-slot details");
        if (details) details.open = true;
        document.getElementById("incomeSourceName")?.focus();
      };
      choices.append(label, selectedCount, all, clear, commit, create);
      const disclosure = document.createElement("details");
      disclosure.className = "history-recovery-disclosure";
      const summary = document.createElement("summary");
      summary.textContent = "Määritä puuttuvat tulolähteet";
      disclosure.append(summary, choices);
      panel.append(disclosure);
      refreshSelectedCount();
    }
    host.append(panel);
  }

  const appendField = (container, label, value) => {
    if (value == null || value === "–") return;
    const item = document.createElement("div");
    item.className = "payslip-field";
    const name = document.createElement("span");
    name.textContent = label;
    const amount = document.createElement("strong");
    amount.textContent = value;
    item.append(name, amount);
    container.append(item);
  };

  let monthKey = null;
  for (const record of sortByPayDate(yearRecords, -1)) {
    const recordMonth = valueOf(record, "payDate")?.slice(0, 7) ?? "";
    if (el("retailVersion") && recordMonth !== monthKey) {
      monthKey = recordMonth;
      host.append(historyMonthHeading(recordMonth, paid));
    }
    const row = document.createElement("details");
    row.className = "history-row payslip-item";
    if (calendar && paid.includes(record)) row.dataset.ledgerDate = record.values.payDate;
    const header = document.createElement("summary");
    header.className = "payslip-summary";
    const heading = document.createElement("span");
    heading.className = "payslip-heading";
    const date = document.createElement("strong");
    date.textContent = fmtDate(valueOf(record, "payDate"));
    const period = document.createElement("span");
    const periodStart = valueOf(record, "payPeriodStart"), periodEnd = valueOf(record, "payPeriodEnd");
    // Retail: a year that both ends share is written once, so the period fits one line.
    const shortStart = el("retailVersion") && periodStart && periodEnd && periodStart.slice(0, 4) === periodEnd.slice(0, 4);
    period.textContent = `${el("retailVersion") ? "Kausi" : "Palkkakausi"} ${shortStart
      ? new Intl.DateTimeFormat("fi-FI", { day: "numeric", month: "numeric" }).format(new Date(periodStart + "T12:00:00"))
      : fmtDate(periodStart)}–${fmtDate(periodEnd)}`;
    const source = document.createElement("span");
    source.textContent = sourceName(record.incomeSourceId);
    heading.append(date, period, source);
    const versionState = document.createElement("span");
    const unresolved = projection.unresolved.includes(record);
    const superseded = !projection.visible.includes(record);
    versionState.textContent = superseded ? "Korvattu versio – ei laskennassa" : unresolved ? "Ratkaisematon – ei laskennassa" : "Huomioidaan laskennassa";
    // Retail: "counted" is the normal case, so only exceptions carry a label.
    if (superseded || unresolved || !el("retailVersion")) heading.append(versionState);
    if (unresolved) {
      const resolve = document.createElement("button");
      resolve.textContent = "Ratkaise palkkatapahtuma";
      resolve.addEventListener("click", event => {
        event.preventDefault();
        currentParsed = null; currentRawText = ""; currentLearnedProfile = null;
        const conflict = findRecordConflict(records, record, { ignoreRecordId: record.id });
        setView("tracking");
        if (conflict) { renderConflict(record, conflict); }
        else {
          currentRecord = record;
          currentParsed = makeManualParsed();
          for (const key of VALUE_KEYS) currentParsed.fields[key].value = record.values[key];
          currentParsed.payLines = record.payLines;
          currentReviewWasManualConfirmation = false;
          renderReview(currentParsed);
          el("status").textContent = "Täydennä puuttuvat tiedot. Alkuperäinen versio säilytetään.";
        }
      });
      heading.append(resolve);
    }
    const state = paymentState(record);
    if (state === "confirmed_future" || record.kind === "forecast") {
      const badge = document.createElement("span");
      badge.className = "mini-state";
      badge.textContent = record.kind === "forecast" ? "Arvio" : "Vahvistettu tuleva";
      heading.append(badge);
    }
    const net = document.createElement("strong");
    net.className = "payslip-net";
    net.textContent = fmtMoney(valueOf(record, "netPay"));
    const arrow = document.createElement("span");
    arrow.className = "payslip-chevron";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "⌄";
    if (el("retailVersion")) {
      if (superseded) {
        row.classList.add("retail-payslip-superseded");
        versionState.classList.add("retail-version-badge");
      }
      const amounts = document.createElement("span");
      amounts.className = "retail-history-amounts";
      const gross = document.createElement("small");
      gross.textContent = "Brutto " + fmtMoney(valueOf(record, "grossPay"));
      net.setAttribute("aria-label", "Netto " + net.textContent);
      amounts.append(net, gross);
      header.append(heading, amounts, arrow);
    } else {
      header.append(heading, net, arrow);
    }
    row.append(header);

    const detail = document.createElement("div");
    detail.className = "payslip-detail";
    const fields = document.createElement("div");
    fields.className = "payslip-fields";
    for (const [label, field] of [
      ["Bruttopalkka", "grossPay"],
      ["Nettopalkka", "netPay"],
      ["Ennakonpidätys", "withholdingPeriod"],
      ["Veronalainen vuosikertymä", "ytdTaxableIncome"],
      ["Verokortin kertymä", "taxCardAccumulatedIncome"],
      ["Verokortin tuloraja", "taxLimit"],
      ["Perusprosentti", "taxRate"],
      ["Ylityötunteja kirjattu", "overtimeHours"],
      ["Ylityökorotukset", "overtimeCompensation"]
    ]) {
      const value = valueOf(record, field);
      if (value == null) continue;
      appendField(fields, label, field === "overtimeHours" ? fmtNumber(value) + " h" : fmtFieldValue(field, value));
    }
    detail.append(fields);
    if (document.getElementById("ledgerOpening") && missing.includes(record)) {
      const sourceChoice = document.createElement("label");
      sourceChoice.className = "history-recovery-choice";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "history-source-choice";
      checkbox.value = record.id;
      checkbox.checked = selectedMissingSources.has(record.id);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selectedMissingSources.add(record.id);
        else selectedMissingSources.delete(record.id);
        refreshSelectedCount();
      });
      sourceChoice.append(checkbox, document.createTextNode(" Valitse tämän laskelman tulolähteen määrittämiseen"));
      detail.prepend(sourceChoice);
    }
    const lines = Array.isArray(record.payLines) ? record.payLines : [];
    if (lines.length) {
      const more = document.createElement("details");
      more.className = "payslip-lines";
      const toggle = document.createElement("summary");
      toggle.textContent = `Näytä tallennetut palkkarivit (${lines.length})`;
      more.append(toggle);
      const list = document.createElement("div");
      list.className = "payslip-line-list";
      for (const line of lines) {
        const label = [line.code, line.label].filter(Boolean).join(" · ");
        const amount = line.amount == null ? "Ei rahasummaa" : fmtMoney(line.amount);
        const unit = line.unitType && line.unitType !== "unit" ? " " + line.unitType : "";
        const quantity = line.quantity == null || line.quantity === line.amount ? "" : ` · ${fmtNumber(line.quantity)}${unit}`;
        appendField(list, label || "Muu palkkarivi", amount + quantity);
      }
      more.append(list);
      detail.append(more);
    }
    const note = document.createElement("p");
    note.className = "muted payslip-footnote";
    note.textContent = "Tässä näkyvät vain paikallisesti tallennetut palkkatiedot, eivät alkuperäisen PDF:n kaikki tiedot.";
    detail.append(note);
    row.append(detail);
    host.append(row);
  }
  if (calendar) updateCalendar();
}

function renderDataSummary(records) {
  el("recordCount").textContent = `${records.length} palkkalaskelmaa paikallisesti`;
  const years = availableYears(records);
  el("recordYears").textContent = years.length ? `Vuodet ${Math.min(...years)}–${Math.max(...years)}` : "Ei vielä historiaa";
}

async function renderLearnedProfileSummary() {
  const profiles = await getLearnedProfiles();
  const observations = profiles.reduce((sum, profile) => sum + Math.max(profile.observations || 0, profile.confirmations || 0), 0);
  const mappedFields = profiles.reduce((sum, profile) => sum + sanitizeMappings(profile.mappings).length, 0);
  if (el("learnedProfileCount")) {
    el("learnedProfileCount").textContent = profiles.length
      ? `${profiles.length} rakennetta · ${observations} havaintoa${mappedFields ? ` · ${mappedFields} opittua kenttää` : ""}`
      : "Ei vielä tunnistettuja rakenteita";
  }
}

function renderConflict(record, conflict) {
  batchQueue?.openWorkspace();
  currentPendingRecord = record;
  currentConflict = conflict;
  currentConflict.expected = conflict.candidates || [conflict.existing];
  el("resultSection").classList.add("hidden");
  el("reviewSection").classList.add("hidden");
  el("unknownSection").classList.add("hidden");
  el("conflictSection").classList.remove("hidden");

  const host = el("conflictSummary");
  host.replaceChildren();
  const choices = conflict.candidates || [conflict.existing];
  const label = document.createElement("label");
  label.className = "paycycle-target-label";
  label.textContent = "Vertailtava aiempi laskelma";
  const select = document.createElement("select");
  select.id = "replacementTarget";
  for (const candidate of choices) {
    const option = document.createElement("option");
    option.value = candidate.id;
    option.textContent = sourceName(candidate.incomeSourceId) + " · " +
      fmtDate(candidate.values.payDate) + " · netto " + fmtMoney(candidate.values.netPay);
    select.append(option);
  }
  select.value = conflict.existing.id;
  select.addEventListener("change", () => {
    const existing = choices.find(row => row.id === select.value);
    renderConflict(record, { ...conflict, existing, differences: recordDifferences(existing, record) });
  });
  label.append(select);
  host.append(label);

  // Put the two real pay dates front and center, not a long field-by-field
  // correction diff that silently frames the earlier payment as erroneous.
  const payments = document.createElement("div");
  payments.className = "paycycle-compare";
  const paymentCard = (row, heading) => {
    const card = document.createElement("div");
    card.className = "paycycle-payment";
    const tag = document.createElement("span");
    tag.className = "paycycle-payment-label";
    tag.textContent = heading;
    const date = document.createElement("strong");
    date.textContent = fmtDate(row.values?.payDate);
    const net = document.createElement("strong");
    net.className = "paycycle-payment-net";
    net.textContent = fmtMoney(row.values?.netPay);
    const period = document.createElement("small");
    period.textContent = "Palkkakausi " + fmtDate(row.values?.payPeriodStart) +
      "–" + fmtDate(row.values?.payPeriodEnd);
    card.append(tag, date, net, period);
    return card;
  };
  payments.append(paymentCard(conflict.existing, "AIEMPI LASKELMA"),
    paymentCard(record, "TARKISTETTAVA LASKELMA"));
  host.append(payments);

  const evidence = paycycleOverlapEvidence(conflict.existing, record);
  const hint = document.createElement("p");
  hint.className = evidence.additiveYtdMatchesLaterGross
    ? "paycycle-evidence paycycle-evidence-positive" : "paycycle-evidence";
  if (evidence.additiveYtdMatchesLaterGross) {
    hint.textContent = "Kertymät viittaavat kahteen erilliseen palkkaan: vuosikertymä kasvaa " +
      fmtMoney(evidence.ytdIncrease) + ", täsmälleen myöhemmän laskelman veronalaisen bruton verran. " +
      "Tämä ei yksin todista, että molemmat on maksettu.";
  } else if (evidence.samePeriod && evidence.differentPayDates) {
    hint.textContent = "Maksupäivät eroavat, vaikka palkkakausi on sama. " +
      "Esimerkiksi palkanmaksurytmin muutos voi selittää tilanteen. " +
      "Palkkakauden yhtäläisyys ei yksin tee laskelmasta virheellistä.";
  } else {
    hint.textContent = "Tiedot voivat tarkoittaa korjausta tai erillistä maksua. " +
      "Sovellus ei yhdistä eikä laske niitä yhteen ennen päätöstä.";
  }
  host.append(hint);

  const actionGuide = document.createElement("p");
  actionGuide.className = "paycycle-action-guide";
  actionGuide.textContent = "Näkyvätkö molemmat nettopalkat oikeina, erillisinä tilitapahtumina? " +
    "Valitse silloin Säilytä molemmat. Jos uusi laskelma korjaa ja korvaa aiemman, " +
    "valitse Korvaa aiempi. Muussa tapauksessa Peruuta ja tarkista laskelmat.";
  host.append(actionGuide);

  const oldNet = conflict.existing.values?.netPay, newNet = record.values?.netPay;
  const preview = document.createElement("p");
  preview.className = "compact-decision paycycle-effect";
  preview.textContent = Number.isFinite(oldNet) && Number.isFinite(newNet)
    ? "Tämän parin vaikutus: korvaa aiempi → " + fmtMoney(newNet) +
      "; säilytä molemmat → " + fmtMoney((Math.round(oldNet*100) + Math.round(newNet*100))/100) +
      ". Peruuta ei muuta historiaa."
    : "Netto puuttuu. Euromääräistä vaikutusta ei voi vahvistaa.";
  host.append(preview);

  const detail = document.createElement("details");
  detail.className = "paycycle-technical-details";
  const detailTitle = document.createElement("summary");
  detailTitle.textContent = "Näytä kenttien tarkka vertailu";
  detail.append(detailTitle);
  for (const [fieldLabel, value] of [
    ["Maksupäivä", fmtFieldValue("payDate", record.values?.payDate)],
    ["Palkkakausi", fmtFieldValue("payPeriodStart", record.values?.payPeriodStart) +
      " – " + fmtFieldValue("payPeriodEnd", record.values?.payPeriodEnd)]
  ]) {
    const row = document.createElement("div");
    row.className = "summary-row";
    const name = document.createElement("span");
    name.textContent = fieldLabel;
    const amount = document.createElement("strong");
    amount.textContent = value;
    row.append(name, amount);
    detail.append(row);
  }
  for (const difference of (conflict.differences || []).slice(0, 12)) {
    const row = document.createElement("div");
    row.className = "summary-row";
    const name = document.createElement("span");
    name.textContent = fieldLabels[difference.key] || difference.key;
    const amount = document.createElement("strong");
    amount.textContent = fmtFieldValue(difference.key, difference.before) + " → " +
      fmtFieldValue(difference.key, difference.after);
    row.append(name, amount);
    detail.append(row);
  }
  host.append(detail);

  el("status").textContent = "Mitään ei yhdistetty automaattisesti. " +
    "Tarkista, onko kyse kahdesta maksetusta palkasta vai korjauslaskelmasta.";
}

async function conflictForRecord(record, ignoreRecordId = null) {
  const records = await getAllRecords();
  return findRecordConflict(records, record, { ignoreRecordId });
}

async function processPdf(file) {
  el("status").textContent = "Luetaan PDF:ää…";
  el("resultSection").classList.add("hidden");
  el("reviewSection").classList.add("hidden");
  el("unknownSection").classList.add("hidden");
  currentRecord = null;
  currentLearnedProfile = null;
  currentReviewWasManualConfirmation = false;
  currentPendingRecord = null;
  currentConflict = null;
  currentPendingWasAutoParsed = false;
  el("conflictSection")?.classList.add("hidden");

  currentIncomeSourceId = el("incomeSourceSelect").value || null;
  el("incomeSourceSelect").value = "";
  const pdf = await extractPdf(file);
  currentRawText = pdf.text;
  currentParsed = parsePayslip(currentRawText, { layout: pdf.layout });
  currentLearnedProfile = await findLearnedProfile(currentParsed.structureSignals);
  const learnedResult = await applyProfileMappings(currentParsed, currentRawText, currentLearnedProfile);
  const accepted = await confirmedRows(learnedResult.parsed, pdf.layout, currentLearnedProfile);
  currentParsed = verifyPayslip(learnedResult.parsed, pdf.layout, accepted, currentLearnedProfile?.readingConfirmed === true);
  currentFingerprint = await sha256(await file.arrayBuffer());
  const saved = await getAllRecords();
  const matching = saved.filter(r => r.sourceHash === currentFingerprint);
  const heads = visibleRevisions(saved).filter(r => matching.some(m => r.id === m.id || r.supersedes?.includes(m.id)));
  if (heads.length === 1 && heads[0].incomeSourceId) {
    if (currentIncomeSourceId && heads[0].incomeSourceId !== currentIncomeSourceId)
      throw new Error("Tämä PDF on jo vahvistettu tulolähteeseen " + sourceName(heads[0].incomeSourceId) + ".");
    currentIncomeSourceId = heads[0].incomeSourceId;
  }
  el("rawText").textContent = currentRawText;

  if (currentParsed.documentType !== "payslip") {
    if (currentLearnedProfile?.trusted) {
      currentParsed.documentType = "payslip";
      currentParsed.sourceProfile = `learned-local:${currentLearnedProfile.id}`;
      currentReviewWasManualConfirmation = true;
      renderReview(currentParsed, problemKeys(currentParsed), true);
      el("reviewTitle").textContent = "Tunnistan rakenteen – tarkista puuttuvat tiedot";
      el("status").textContent = "Tämä rakenne on vahvistettu aiemmin palkkalaskelmaksi tällä laitteella.";
      return { state: "review" };
    }
    renderUnknown(pdf);
    return { state: "unknown" };
  }

  // The user has already saved this very file. A newer reader only adds the rows
  // that the earlier one left out, so there is nothing to ask again.
  const saver = heads.length === 1 ? heads[0] : null;
  if (saver?.sourceHash === currentFingerprint && saver.parser?.version !== PARSER_VERSION && saver.incomeSourceId === currentIncomeSourceId) {
    const result = await upsertRecord({ ...makeRecordFromParsed(currentParsed, currentFingerprint), incomeSourceId: currentIncomeSourceId });
    if (result.filled) {
      renderSuccess(result.record, true);
      await renderAll();
      el("status").textContent = "Laskelma oli jo tallessa. Sen palkkarivit luettiin uudelleen, ja aiemmin tallennetut summat säilyivät.";
      return { state: "filled" };
    }
  }

  if (canAutoAccept(currentParsed)) {
    const record = { ...makeRecordFromParsed(currentParsed, currentFingerprint), incomeSourceId: currentIncomeSourceId };
    const conflict = await conflictForRecord(record);
    if (conflict) {
      currentPendingWasAutoParsed = true;
      renderConflict(record, conflict);
      return { state: "conflict" };
    }

    const result = await upsertRecord(record);
    await rememberCurrentStructure({ autoParsed: true });
    renderSuccess(result.record, result.mergedDuplicate);
    await renderAll();
    el("status").textContent = result.mergedDuplicate
      ? "Sama palkka löytyi historiasta. Tiedot yhdistettiin ilman tuplaa."
      : "Palkkalaskelma tunnistettiin varmasti ja tallennettiin automaattisesti.";
    return { state: result.mergedDuplicate ? "duplicate" : "saved" };
  }

  renderReview(currentParsed, problemKeys(currentParsed));
  el("status").textContent = "Palkkalaskelma tunnistettiin, mutta yksi tai useampi ydinkohta tarvitsee tarkistuksen.";
  return { state: "review" };
}

let payrollBusy = false;
function payrollAction(action) {
  return async event => {
    if (payrollBusy) return;
    payrollBusy = true;
    const controls = ["pdfInput", "backupInput", "saveButton", "replaceConflictButton", "keepBothConflictButton", "cancelConflictButton"]
      .map(el).filter(Boolean);
    controls.forEach(control => { control.disabled = true; });
    try { await action(event); }
    catch (error) {
      el("status").textContent = error.message;
      if (error.incoming) {
        const conflict = await conflictForRecord(error.incoming);
        if (conflict) renderConflict(error.incoming, conflict);
      }
    } finally {
      payrollBusy = false;
      controls.forEach(control => { control.disabled = false; });
      batchQueue?.resumeAfterDecision();
    }
  };
}


function installPdfBatchQueue() {
  // Only enabled in the isolated Beta. File objects are kept in memory and are
  // never written to IndexedDB, backups, service workers or analytics.
  const upload = document.querySelector(".beta-pdf-slot");
  if (!upload) return null;
  const group = document.createElement("details");
  group.id = "betaBatchQueue";
  group.className = "beta-batch-queue";
  const title = document.createElement("summary");
  title.textContent = "Tuo useita palkkalaskelmia samalla kertaa";
  const inner = document.createElement("div");
  const pickerLabel = document.createElement("label");
  pickerLabel.className = "beta-import-picker";
  pickerLabel.textContent = "1. Valitse PDF-tiedostot";
  const picker = document.createElement("input");
  picker.id = "betaBatchInput";
  picker.type = "file"; picker.accept = "application/pdf"; picker.multiple = true;
  picker.setAttribute("aria-label","Valitse palkkalaskelmat PDF-tiedostoina");
  picker.setAttribute("aria-describedby","betaFileSelection");
  const pickButton = document.createElement("span");
  pickButton.className = "beta-import-picker-button";
  pickButton.textContent = "Valitse PDF:t";
  pickerLabel.append(picker,pickButton);
  const selectedFiles = document.createElement("p");
  selectedFiles.id = "betaFileSelection";
  selectedFiles.className = "beta-file-selection";
  selectedFiles.setAttribute("role","status");
  selectedFiles.setAttribute("aria-live","polite");
  const payerLabel = document.createElement("label");
  payerLabel.textContent = "Valitse tulolähde";
  const payer = document.createElement("select");
  payer.id = "betaBatchSource";
  payer.setAttribute("aria-label", "Erätuonnin tulolähde");
  payerLabel.append(payer);
  // The source selector and source creation are a single decision point.
  // Move the existing controls rather than creating duplicate source forms.
  const sourceControls = document.createElement("section");
  sourceControls.id = "betaImportSourceControls";
  sourceControls.className = "beta-import-source-controls";
  const sourceHeading = document.createElement("h3");
  sourceHeading.textContent = "2. Tulolähde";
  sourceControls.append(sourceHeading,payerLabel);
  const sourceCreation = document.createElement("div");
  sourceCreation.className = "beta-import-source-creation";
  const sourceNameLabel = document.getElementById("incomeSourceName")?.closest("label");
  const sourceCreateButton = document.getElementById("createIncomeSource");
  const sourceDisclosure = sourceCreateButton?.closest("details");
  if (sourceNameLabel && sourceCreateButton && sourceDisclosure && upload.contains(sourceDisclosure)) {
    sourceNameLabel.firstChild.textContent = "Uusi tulolähde (tarvittaessa)";
    sourceCreation.append(sourceNameLabel,sourceCreateButton);
    if (el("retailVersion")) {
      const summary = sourceDisclosure.querySelector("summary");
      summary.textContent = "Luo uusi tulolähde";
      sourceDisclosure.classList.add("retail-source-disclosure");
      sourceDisclosure.open = false;
      sourceDisclosure.append(sourceCreation);
      sourceControls.append(sourceDisclosure);
    } else {
      sourceControls.append(sourceCreation);
      sourceDisclosure.remove();
    }
  }
  const note = document.createElement("p");
  note.textContent = "Valitse tulolähde tietoisesti. Jos joukossa on eri työnantajien laskelmia, vaihda lähde ennen niiden käsittelyä. Ristiriita odottaa käyttäjän päätöstä. Sen jälkeen loput PDF:t käsitellään automaattisesti.";
  const autoLabel = document.createElement("label");
  autoLabel.className = "beta-batch-auto";
  const auto = document.createElement("input");
  auto.id = "betaBatchAuto";
  auto.type = "checkbox";
  autoLabel.append(auto, document.createTextNode(" Käsittele selkeät PDF:t peräkkäin (pysähdy ristiriitaan)"));
  const actions = document.createElement("div");
  actions.className = "beta-batch-actions";
  const next = document.createElement("button");
  next.type = "button"; next.id = "betaBatchNext";
  next.textContent = "Käsittele seuraava";
  const skip = document.createElement("button");
  skip.type = "button"; skip.id = "betaBatchSkip";
  skip.textContent = "Ohita epäselvä tiedosto";
  skip.className = "secondary";
  const clear = document.createElement("button");
  clear.type = "button"; clear.id = "betaBatchClear";
  clear.textContent = "Tyhjennä jono";
  clear.className = "secondary";
  actions.append(next, skip, clear);
  const status = document.createElement("p");
  status.id = "betaBatchStatus";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const list = document.createElement("ol");
  list.id = "betaBatchFiles";
  const disclaimer = document.createElement("p");
  disclaimer.textContent = "Jono säilyy vain tällä avoimella sivulla. Jos suljet sovelluksen, valitse tiedostot uudelleen: jo tallennetut tunnistetaan tiivisteellä eikä samaa PDF:ää kirjata kahdesti.";
  inner.append(pickerLabel,selectedFiles,sourceControls,note,autoLabel,actions,status,list,disclaimer);
  group.append(title, inner);
  upload.after(group);
  const mainPicker = document.getElementById("pdfInput");
  // The primary upload control must accept multiple files too; don't make the
  // user discover a second, collapsed picker just to import a year's payslips.
  if (mainPicker) mainPicker.multiple = true;
  const mainPickerCaption = upload.querySelector(".file-button span");
  if (mainPickerCaption) mainPickerCaption.textContent = "Lisää PDF:t (yksi tai monta)";

  let entries = [];
  let cursor = 0;
  let awaiting = -1;
  let running = false;
  // A conflict holds only the current PDF. After an explicit user decision,
  // the remaining files resume without another button or bulk confirmation.
  let resumeRequested = false;
  let resumingBatch = false;
  const finished = new Set(["saved", "duplicate", "filled", "skipped", "error"]);
  const labels = {
    pending:"Odottaa", processing:"Luetaan", saved:"Tallennettu",
    duplicate:"Jo tallennettu", filled:"Rivit täydennetty", review:"Tarkistettava",
    conflict:"Ristiriita — päätös tarvitaan", unknown:"Ei tunnistettu",
    skipped:"Ohitettu", error:"Virhe — tarkista Historiasta"
  };
  function refreshSources() {
    const previous = payer.value;
    payer.replaceChildren(new Option("Valitse tulolähde", ""));
    for (const source of incomeSources) payer.add(new Option(source.name, source.id));
    if (incomeSources.some(source => source.id === previous)) payer.value = previous;
  }
  function refresh() {
    const counts = entries.reduce((out, entry) => {
      out[entry.state] = (out[entry.state] || 0) + 1; return out;
    }, {});
    selectedFiles.textContent = entries.length
      ? entries.length === 1
        ? "1 PDF valittu: " + entries[0].name
        : entries.length + " PDF-tiedostoa jonossa"
      : "Ei PDF-tiedostoja jonossa.";
    fileLog.hidden = !entries.length;
    status.textContent = entries.length
      ? (entries.length === 1 ? "1 tiedosto" : entries.length + " tiedostoa") + " · tallennettu " + (counts.saved || 0) +
        " · jo olemassa " + (counts.duplicate || 0) +
        (counts.filled ? " · täydennetty " + counts.filled : "") +
        " · tarkistettava " + ((counts.review || 0)+(counts.conflict || 0)+(counts.unknown || 0)) +
        " · ohitettu " + ((counts.skipped || 0)+(counts.error || 0)) +
        (awaiting >= 0 ? " · Tee päätös avoimesta tarkistuksesta. Jono jatkuu sitten automaattisesti." : "")
      : "Valitse PDF:t aloittaaksesi. Mitään ei lähetetä palvelimelle.";
    next.disabled = running || awaiting >= 0 || cursor >= entries.length || !payer.value;
    picker.disabled = running;
    payer.disabled = running;
    auto.disabled = running;
    skip.disabled = running || awaiting < 0;
    clear.disabled = running || !entries.length;
    list.replaceChildren();
    entries.forEach((entry,i)=>{
      const item = document.createElement("li");
      item.className = "beta-batch-entry";
      const name = document.createElement("span");
      // File name is shown locally only, never persisted or logged.
      name.textContent = (i+1) + ". " + entry.name;
      const state = document.createElement("small");
      state.textContent = labels[entry.state] || entry.state;
      item.append(name, state);
      list.append(item);
    });
  }
  function releaseEntry(entry,state) {
    entry.state=state; entry.file=null;
  }
  function complete(state) {
    if (awaiting < 0) return;
    releaseEntry(entries[awaiting],state);
    awaiting=-1;
    resumeRequested = cursor < entries.length;
    refresh();
  }
  function resumeAfterDecision() {
    if (!resumeRequested || running || payrollBusy || awaiting >= 0 ||
        cursor >= entries.length || !payer.value || workspace.hidden) return;
    resumeRequested = false;
    resumingBatch = true;
    // This is the existing guarded queue runner, not a new UI action.
    next.click();
  }
  function skipCurrent(resume = true) {
    if (awaiting < 0) return;
    releaseEntry(entries[awaiting],"skipped");
    awaiting=-1;
    for (const id of ["reviewSection","unknownSection","conflictSection"])
      document.getElementById(id)?.classList.add("hidden");
    currentParsed=null; currentPendingRecord=null; currentConflict=null;
    currentRawText="";
    document.getElementById("rawText").textContent="";
    el("status").textContent="Tiedosto ohitettu. Mitään ei tallennettu.";
    resumeRequested = resume && cursor < entries.length;
    refresh();
    if (resume) resumeAfterDecision();
  }
  function enqueueFiles(files, fromPrimary = false) {
    if (running || awaiting >= 0) {
      group.open = true;
      status.textContent = "Käsittele avoin PDF-tarkistus ennen uusien PDF:ien valintaa.";
      return false;
    }
    const selected = Array.from(files || []);
    const valid=selected.filter(file => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    if (!valid.length || valid.length > 80) {
      group.open = true;
      status.textContent = "Valitse 1–80 PDF-tiedostoa yhdellä kertaa.";
      return false;
    }
    if (entries.some(entry=>!finished.has(entry.state))) {
      group.open = true;
      status.textContent = "Käsittele tai tyhjennä nykyinen PDF-jono ennen uuden avaamista.";
      return false;
    }
    entries = valid.map(file => ({file,name:file.name,state:"pending"}));
    cursor = 0; awaiting = -1; resumeRequested = false; resumingBatch = false;
    if (fromPrimary && !payer.value) {
      const chosen = el("incomeSourceSelect")?.value || "";
      if (incomeSources.some(source => source.id === chosen)) payer.value = chosen;
    }
    group.open = true;
    refresh();
    if (selected.length !== valid.length) status.textContent += " Muut kuin PDF-tiedostot ohitettiin.";
    return true;
  }
  picker.addEventListener("change", () => {
    const chosen = Array.from(picker.files || []);
    picker.value = "";
    enqueueFiles(chosen);
  });
  payer.addEventListener("change",refresh);
  skip.addEventListener("click",skipCurrent);
  clear.addEventListener("click",()=>{
    if (running) return;
    if (!confirm("Tyhjennetäänkö vain käsittelemättömien PDF-tiedostojen jono? Jo tallennetut palkat säilyvät.")) return;
    if (awaiting>=0) skipCurrent(false);
    entries=[]; cursor=0; awaiting=-1; refresh();
  });
  next.addEventListener("click",payrollAction(async()=>{
    if (running || awaiting>=0 || !payer.value || cursor>=entries.length) return;
    const continuing = resumingBatch;
    resumingBatch = false;
    if (auto.checked && !continuing && entries.length - cursor > 1 && !confirm("Käsitelläänkö jäljellä olevat "+(entries.length-cursor)+" PDF:t tulolähteelle "+sourceName(payer.value)+"? Varmoja PDF:iä tallennetaan automaattisesti. Valitse manuaalinen käsittely, jos mukana on eri työnantajien laskelmia.")) return;
    const processingSource = payer.value; // Locked for this run, even if the UI changes elsewhere.
    running=true;
    try {
      while(cursor<entries.length) {
        if(!payer.value) break;
        const index=cursor++;
        const entry=entries[index];
        entry.state="processing";
        refresh();
        try {
          el("incomeSourceSelect").value=processingSource;
          const result=await processPdf(entry.file);
          if (["saved", "duplicate", "filled"].includes(result?.state)) {
            showBatchOutcome();
            releaseEntry(entry,result.state);
            refresh();
            if (!auto.checked && !continuing) break;
            continue;
          }
          entry.state=result?.state || "review";
          awaiting=index;
          refresh();
          break;
        } catch(error) {
          releaseEntry(entry,"error");
          el("status").textContent="PDF:n käsittely keskeytyi: "+error.message+" Tarkista Historiasta, tallentuiko laskelma.";
          refresh();
          break;
        }
      }
    } finally {
      running=false; refresh();
    }
  }));

  // One entry point on Seuranta; all import work lives in a focused sheet.
  // Existing parser, source, revision and conflict contracts remain untouched.
  const entry = document.createElement("div");
  entry.className = "beta-import-entry";
  entry.id = "betaImportEntry";
  const openButton = document.createElement("button");
  openButton.id = "betaImportOpen";
  openButton.type = "button";
  openButton.textContent = "Tuo palkkalaskelmat";
  entry.append(openButton);
  upload.before(entry);

  const workspace = document.createElement("section");
  workspace.id = "betaImportWorkspace";
  workspace.className = "beta-import-workspace";
  workspace.hidden = true;
  workspace.setAttribute("aria-label", "Palkkalaskelmien tuonti");
  workspace.setAttribute("role", "dialog");
  workspace.setAttribute("aria-modal", "true");
  const header = document.createElement("header");
  header.className = "beta-import-header";
  const back = document.createElement("button");
  back.id = "betaImportBack";
  back.type = "button";
  back.textContent = "← Seurantaan";
  const heading = document.createElement("div");
  const headingTitle = document.createElement("h2");
  headingTitle.textContent = "Palkkalaskelmien tuonti";
  const headingSubtitle = document.createElement("p");
  headingSubtitle.textContent = "Valitse PDF:t ja tulolähde. Jos jokin palkkalaskelma vaatii tarkistusta, tuonti pysähtyy.";
  heading.append(headingTitle, headingSubtitle);
  header.append(back, heading);

  const fileLog = document.createElement("section");
  fileLog.id = "betaImportFilesPanel";
  fileLog.className = "beta-import-file-details";
  fileLog.hidden = true;
  const fileLogTitle = document.createElement("h3");
  fileLogTitle.textContent = "Valitut tiedostot";
  list.before(fileLog);
  fileLog.append(fileLogTitle,list,clear);
  selectedFiles.after(fileLog);
  // The list is visible, but its own scroll area prevents 80 items from
  // turning the import form into an unbounded page.
  const help=document.createElement("p");
  help.className="beta-import-privacy-note";
  help.textContent="PDF:t käsitellään vain laitteellasi. Tarvittaessa valitse eri työnantajan tiedostot erikseen.";
  note.replaceWith(help);
  // Keep the one-file legacy input in the DOM for older import integrations,
  // but users see only the multi-capable picker in this sheet.
  workspace.append(header, group, upload);
  for (const id of ["resultSection","unknownSection","reviewSection","conflictSection"]) {
    const section = document.getElementById(id);
    if (section) workspace.append(section);
  }
  entry.after(workspace);

  title.textContent = "PDF-tuontijono";
  pickerLabel.firstChild.textContent = "1. Valitse PDF-tiedostot";
  auto.checked = false; // Legacy single-step tests remain available; the visible action enables bulk flow.
  autoLabel.classList.add("beta-import-legacy-control");
  next.textContent = "Tallenna palkkalaskelmat";
  note.textContent = "Kaikki käsitellään vain tällä laitteella. Erilliset työnantajat tarkistetaan omana eränään.";
  disclaimer.textContent = "Alkuperäiset PDF:t eivät tallennu sovellukseen. Kesken jääneen jonon voit valita uudelleen; jo tallennettu laskelma tunnistetaan.";
  function openWorkspace() {
    workspace.hidden = false;
    document.body.classList.add("beta-import-active");
    group.open = true;
    workspace.scrollTop = 0;
    refresh();
  }
  function closeWorkspace() {
    if (running) return;
    workspace.hidden = true;
    document.body.classList.remove("beta-import-active");
    openButton.focus();
  }
  openButton.addEventListener("click", () => {
    auto.checked = true;
    openWorkspace();
    picker.focus();
  });
  back.addEventListener("click", closeWorkspace);
  workspace.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); closeWorkspace(); }
  });
  picker.addEventListener("change", openWorkspace);
  // Hide file-by-file result detail during bulk import; status row is sufficient.
  function showBatchOutcome() {
    if (!workspace.hidden && entries.length) {
      document.getElementById("resultSection")?.classList.add("hidden");
    }
  }

  refreshSources();
  refresh();
  return { refreshSources, complete, skipCurrent, resumeAfterDecision, enqueueFiles, openWorkspace, closeWorkspace,
    isAwaiting() { return awaiting >= 0; },
    hasPending() { return awaiting >= 0 || entries.some(entry => !finished.has(entry.state)); },
    chooseSource(id) {
      if(incomeSources.some(source=>source.id===id)) payer.value=id;
      refresh();
    }
  };
}

el("createIncomeSource").addEventListener("click", payrollAction(async () => {
  const source = await createIncomeSource(el("incomeSourceName").value);
  el("incomeSourceName").value = "";
  await populateIncomeSources();
  el("incomeSourceSelect").value = source.id;
  batchQueue?.chooseSource(source.id);
}));
el("pdfInput").addEventListener("change", payrollAction(async event => {
  // File selection can race with async database initialization after page load.
  // The focused import sheet must exist before any result/review is rendered.
  if (appReadyPromise) await appReadyPromise;
  if (batchQueue?.isAwaiting()) {
    el("status").textContent = "Tarkista tai ohita keskeneräinen erätuonnin PDF ennen yksittäistä tuontia.";
    event.target.value = "";
    return;
  }
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  batchQueue?.openWorkspace();
  if (files.length > 1) {
    // The original single-file handler must never silently discard all but
    // the first chosen file. Route bulk selection into the reviewed queue.
    const queued = batchQueue?.enqueueFiles(files, true);
    event.target.value = "";
    if (!queued) el("status").textContent = "Usean PDF:n valinta vaatii avoimen tuontijonon. Tarkista jonon tila.";
    else el("status").textContent = files.length + " PDF:ää valittu. Valitse tulolähde ja käsittele jono alla.";
    return;
  }
  if (batchQueue?.hasPending()) {
    el("status").textContent = "Käsittele tai tyhjennä avoin PDF-jono ennen erillistä tuontia.";
    event.target.value = "";
    return;
  }
  const file = files[0];
  try {
    await processPdf(file);
  } catch (err) {
    if (err.incoming) {
      const conflict = await conflictForRecord(err.incoming);
      if (conflict) { renderConflict(err.incoming, conflict); return; }
    }
    el("status").textContent = `PDF:n luku epäonnistui: ${err.message}`;
  } finally {
    event.target.value = "";
  }
}));

el("saveButton").addEventListener("click", payrollAction(async () => {
  if (!currentParsed) return;
  const editedValues = collectEditedValues();
  const base = currentRecord || { ...makeRecordFromParsed(currentParsed, currentFingerprint), incomeSourceId: currentIncomeSourceId };
  const record = refreshRecordNotices(applyUserCorrections(base, editedValues));

  const missing = requiredFields.filter(key => record.values[key] == null || record.values[key] === "");
  if (missing.length) {
    el("status").textContent = "Täytä vielä maksupäivä, brutto, netto ja vuosikertymä ennen tallennusta.";
    return;
  }

  const blocking = (record.notices || []).filter(notice => notice.level === "blocking");
  if (blocking.length) {
    el("status").textContent = blocking[0].message;
    return;
  }

  const conflict = await conflictForRecord(record, currentRecord?.id || null);
  if (conflict) {
    currentPendingWasAutoParsed = false;
    renderConflict(record, conflict);
    return;
  }

  const rows = await rowsToRemember(record.corrections);
  const readingConfirmed = readingToRemember(record.corrections);
  const result = await upsertRecord(record);
  const confirmed = currentReviewWasManualConfirmation || Object.keys(record.corrections || {}).length > 0;
  const mappingUpdates = confirmed
    ? await learnMappingsFromCorrections(currentRawText, record.corrections)
    : [];
  const learned = await rememberCurrentStructure({ confirmed, autoParsed: false, mappingUpdates, rows, readingConfirmed });
  renderSuccess(result.record, result.mergedDuplicate);
  batchQueue?.complete(result.mergedDuplicate ? "duplicate" : "saved");
  await renderAll();
  el("status").textContent = learned
    ? "Korjaus tallennettu. Palkkalaskelman rakennehavainto päivitettiin paikallisesti."
    : "Korjaus tallennettu.";
}));

el("replaceConflictButton")?.addEventListener("click", payrollAction(async () => {
  if (!currentPendingRecord || !currentConflict?.existing?.id) return;
  const confirmed = currentReviewWasManualConfirmation || Object.keys(currentPendingRecord.corrections || {}).length > 0;
  const mappingUpdates = confirmed
    ? await learnMappingsFromCorrections(currentRawText, currentPendingRecord.corrections)
    : [];
  let replacement;
  try { replacement = await replaceRecord(currentConflict.existing.id, currentPendingRecord, currentConflict.expected); } catch (error) { el("status").textContent = error.message; await renderAll(); return; }
  await rememberCurrentStructure({ confirmed, autoParsed: currentPendingWasAutoParsed, mappingUpdates, rows: await rowsToRemember(currentPendingRecord.corrections), readingConfirmed: readingToRemember(currentPendingRecord.corrections) });
  renderSuccess(replacement, false);
  batchQueue?.complete("saved");
  el("resultBadge").textContent = "Korvattu";
  el("resultTitle").textContent = "Aiempi laskelma korvattu";
  el("resultSubtitle").textContent = "Samalle palkka-ajalle ollut aiempi versio korvattiin tällä laskelmalla.";
  await renderAll();
  el("status").textContent = "Ristiriita ratkaistiin korvaamalla aiempi versio.";
}));

el("keepBothConflictButton")?.addEventListener("click", payrollAction(async () => {
  if (!currentPendingRecord) return;
  const confirmed = currentReviewWasManualConfirmation || Object.keys(currentPendingRecord.corrections || {}).length > 0;
  const mappingUpdates = confirmed
    ? await learnMappingsFromCorrections(currentRawText, currentPendingRecord.corrections)
    : [];
  let separate;
  try { separate = await saveRecordSeparately(currentPendingRecord, currentConflict.expected); } catch (error) { el("status").textContent = error.message; await renderAll(); return; }
  await rememberCurrentStructure({ confirmed, autoParsed: currentPendingWasAutoParsed, mappingUpdates, rows: await rowsToRemember(currentPendingRecord.corrections), readingConfirmed: readingToRemember(currentPendingRecord.corrections) });
  renderSuccess(separate, false);
  batchQueue?.complete("saved");
  el("resultBadge").textContent = "Molemmat";
  el("resultTitle").textContent = "Molemmat laskelmat säilytettiin";
  el("resultSubtitle").textContent = "Molemmat vahvistetut maksut huomioidaan laskennassa kerran.";
  await renderAll();
  el("status").textContent = "Ristiriita ratkaistiin säilyttämällä molemmat versiot.";
}));

el("cancelConflictButton")?.addEventListener("click", () => {
  currentPendingRecord = null;
  currentConflict = null;
  currentPendingWasAutoParsed = false;
  el("conflictSection")?.classList.add("hidden");
  batchQueue?.skipCurrent();
  el("status").textContent = "Tallennus peruttiin. Historiadataa ei muutettu.";
});

el("editParsedButton").addEventListener("click", () => {
  if (!currentParsed || !currentRecord) return;
  renderReview(currentParsed, null);
});

el("showAllButton").addEventListener("click", () => {
  if (!currentParsed) return;
  renderReview(currentParsed, null);
});

el("rawToggle").addEventListener("click", () => el("rawText").classList.toggle("hidden"));
el("chooseAnotherButton").addEventListener("click", () => el("pdfInput").click());
el("manualEntryButton").addEventListener("click", () => {
  if (!currentParsed) currentParsed = makeManualParsed();
  currentParsed.documentType = "payslip";
  currentReviewWasManualConfirmation = true;
  currentRecord = null;
  renderReview(currentParsed, requiredFields, true);
});

for (const button of document.querySelectorAll("[data-view-target]")) {
  button.addEventListener("click", () => setView(button.dataset.viewTarget));
}

for (const id of ["dashboardYear", "historyYear", "analysisYear"]) {
  el(id).addEventListener("change", async event => {
    selectedYear = Number(event.target.value);
    await renderAll();
  });
}

el("exportButton").addEventListener("click", async () => {
  const records = await getAllRecords();
  const learnedProfiles = await getLearnedProfiles();
  const backup = makeBackup(records, { learnedProfiles, incomeSources: await getIncomeSources(), bankSnapshots: await getBankAnchors(), rowNames: await getRowNames() });
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `palkka-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
  el("backupStatus").textContent = "Varmuuskopio luotu. Säilytä tiedosto paikassa, josta saat sen myös uudella puhelimella.";
});

document.addEventListener("pay-row-named", () => renderAll());

el("importButton").addEventListener("click", () => el("backupInput").click());
el("backupInput").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  let payrollRestored = false;
  try {
    const payload = JSON.parse(await file.text());
    const records = parseBackup(payload);
    const learnedProfiles = parseBackupLearnedProfiles(payload);
    const bankSnapshots = parseBackupBankSnapshots(payload);
    const rowNames = safeRowNames(payload.rowNames);
    const result = await mergeManyRecords(records, parseBackupIncomeSources(payload));
    payrollRestored = true;
    if (bankSnapshots.length) await restoreBankAnchors(bankSnapshots);
    if (Object.keys(rowNames).length) await setSetting(ROW_NAMES_KEY, { ...rowNames, ...await getRowNames() });
    if (learnedProfiles.length) await mergeLearnedProfiles(learnedProfiles);
    await renderAll();
    const preserved = result.conflictsPreserved
      ? `, ${result.conflictsPreserved} ristiriitaversiota säilytetty erillään`
      : "";
    el("backupStatus").textContent = `Palautus valmis: ${result.added} uutta, ${result.merged} yhdistettyä/jo olemassa olevaa${preserved}${learnedProfiles.length ? `, ${learnedProfiles.length} tunnistettua rakennetta` : ""}${bankSnapshots.length ? `, ${bankSnapshots.length} työaikapankin saldoa` : ""}.`;
  } catch (err) {
    el("backupStatus").textContent = payrollRestored
      ? `Palkkatiedot palautettiin. Palautuksen viimeistely epäonnistui: ${err.message}`
      : `Palautus epäonnistui: ${err.message}`;
  } finally {
    event.target.value = "";
  }
});

el("clearLearnedButton")?.addEventListener("click", async () => {
  if (!confirm("Nollataanko tällä laitteella opitut palkkalaskelmarakenteet? Palkkahistoriaa ei poisteta.")) return;
  await setLearnedProfiles([]);
  currentLearnedProfile = null;
  await renderLearnedProfileSummary();
  el("backupStatus").textContent = "Tunnistetut rakenteet nollattu. Palkkahistoria säilyi ennallaan.";
});

el("clearButton").addEventListener("click", async () => {
  if (!confirm("Poistetaanko kaikki tämän laitteen paikallisesti tallentamat palkkatiedot, tulolähteet ja työaikapankin saldot? Tätä ei voi perua ilman varmuuskopiota.")) return;
  await clearAllRecords();
  await setLearnedProfiles([]);
  currentRecord = null;
  currentParsed = null;
  el("resultSection").classList.add("hidden");
  el("reviewSection").classList.add("hidden");
  el("unknownSection").classList.add("hidden");
  await renderAll();
  el("backupStatus").textContent = "Paikallinen palkkahistoria, tulolähteet, työaikapankin saldot ja tunnistetut rakenteet poistettu.";
});

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  el("installButton").classList.remove("hidden");
});

el("installButton").addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  el("installButton").classList.add("hidden");
});

async function init() {
  try {
    initPlannerBridge();
    initBetaYearProgress();
    await initInsightsUi();
    initScenarioUi();
    try {
      const migration = await migrateLegacyLocalStorage();
      if (migration.migrated) el("status").textContent = `Vanha paikallinen historia siirrettiin uuteen tietokantaan (${migration.migrated} laskelmaa).`;
    } catch (error) {
      const warning = el("retailSystemError") ?? el("status");
      warning.textContent = error.message;
      warning.hidden = false;
    }
    await renderAll();
    batchQueue = installPdfBatchQueue();
  } catch (err) {
    console.error(err);
    const warning = el("retailSystemError") ?? el("status");
    warning.textContent = `Paikallisen tietokannan avaaminen epäonnistui: ${err.message}`;
    warning.hidden = false;
  }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
}

appReadyPromise = init();

// A file can be chosen before this module has loaded, and that change event
// reached nobody. Handle the waiting file now.
if (el("pdfInput").files?.length) el("pdfInput").dispatchEvent(new Event("change"));
