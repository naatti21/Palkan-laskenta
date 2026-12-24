import test from "node:test";
import assert from "node:assert/strict";
import {
  applyUserCorrections,
  makeBackup,
  makeRecordFromParsed,
  migrateLegacyRecord,
  parseBackup,
  parseBackupLearnedProfiles,
  paymentState,
  classifyRecordRelation,
  findRecordConflict,
  payEventKeyFromValues
} from "../model.js";
import { parsePayslip } from "../parser.js";
import { readFile } from "node:fs/promises";

test("legacy-data siirtyy kanoniseen malliin ilman tunnistetietoja", () => {
  const legacy = {
    payDate: "2025-12-31",
    grossPay: 3000,
    netPay: 1900,
    ytdTaxableIncome: 70000,
    employerName: "EI SAA TALLENTUA",
    employeeName: "EI SAA TALLENTUA",
    bankAccount: "FI00 0000 0000 0000 00",
    rawText: "henkilötietoja"
  };
  const record = migrateLegacyRecord(legacy);
  const json = JSON.stringify(record);
  assert.equal(record.taxYear, 2025);
  assert.equal(json.includes("EI SAA TALLENTUA"), false);
  assert.equal(json.includes("FI00"), false);
  assert.equal(json.includes("henkilötietoja"), false);
});

test("käyttäjän korjaus säilyttää parserin alkuperäisen arvon", async () => {
  const text = await readFile(new URL("./fixtures/variant-a.txt", import.meta.url), "utf8");
  const parsed = parsePayslip(text);
  const record = makeRecordFromParsed(parsed, "abc");
  const corrected = applyUserCorrections(record, { grossPay: 3213.01 });
  assert.equal(corrected.values.grossPay, 3213.01);
  assert.equal(corrected.corrections.grossPay.parserValue, 3212.79);
  assert.equal(corrected.corrections.grossPay.userValue, 3213.01);
  assert.equal(corrected.id, record.id);
});

test("varmuuskopio palautuu ilman PDF-raakatekstiä", async () => {
  const text = await readFile(new URL("./fixtures/variant-a.txt", import.meta.url), "utf8");
  const record = makeRecordFromParsed(parsePayslip(text), "abc");
  const backup = makeBackup([record]);
  const restored = parseBackup(backup);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].values.netPay, 1831.61);
  assert.equal("rawText" in restored[0], false);
});

test("tuleva oikea palkkalaskelma on vahvistettu tuleva eikä virhe", async () => {
  const text = await readFile(new URL("./fixtures/variant-a.txt", import.meta.url), "utf8");
  const record = makeRecordFromParsed(parsePayslip(text), "abc");
  assert.equal(paymentState(record, new Date("2026-10-01T12:00:00")), "confirmed_future");
  assert.equal(paymentState(record, new Date("2026-10-10T12:00:00")), "realized");
});


test("toinen käyttäjäkorjaus ei hukkaa parserin alkuperäistä arvoa", async () => {
  const text = await readFile(new URL("./fixtures/variant-a.txt", import.meta.url), "utf8");
  const original = makeRecordFromParsed(parsePayslip(text), "abc");
  const first = applyUserCorrections(original, { grossPay: 3213.01 });
  const second = applyUserCorrections(first, { grossPay: 3214.02 });
  assert.equal(second.corrections.grossPay.parserValue, 3212.79);
  assert.equal(second.corrections.grossPay.userValue, 3214.02);
  const reverted = applyUserCorrections(second, { grossPay: 3212.79 });
  assert.equal(reverted.corrections.grossPay, undefined);
});

test("nykyisen skeeman tuonnissa ylimääräinen henkilötietorakenne pudotetaan", () => {
  const input = {
    recordSchemaVersion: 1,
    id: "x",
    values: { payDate: "2026-01-02", grossPay: 1000, netPay: 700, ytdTaxableIncome: 1000 },
    personal: { name: "EI SAA SÄILYÄ", employer: "EI SAA SÄILYÄ" },
    rawText: "EI SAA SÄILYÄ",
    payLines: []
  };
  const record = migrateLegacyRecord(input);
  const json = JSON.stringify(record);
  assert.equal(json.includes("EI SAA SÄILYÄ"), false);
  assert.equal("personal" in record, false);
  assert.equal("rawText" in record, false);
});


test("varmuuskopio voi sisältää vain tunnisteettomat opitut rakenneprofiilit", async () => {
  const text = await readFile(new URL("./fixtures/variant-a.txt", import.meta.url), "utf8");
  const record = makeRecordFromParsed(parsePayslip(text), "abc");
  const learnedProfiles = [{
    id: "layout-1",
    signals: ["title:palkkalaskelma", "label:palkkakausi", "label:maksupaiva", "name:EI-SAA-TALLENTUA"],
    confirmations: 2,
    sourceProfile: "generic-text-pdf"
  }];
  const backup = makeBackup([record], { learnedProfiles });
  const restored = parseBackupLearnedProfiles(backup);
  assert.equal(restored.length, 1);
  assert.deepEqual(restored[0].signals, ["label:maksupaiva", "label:palkkakausi", "title:palkkalaskelma"]);
  assert.equal(JSON.stringify(backup).includes("rawText"), false);
  assert.equal(JSON.stringify(backup).includes("EI-SAA-TALLENTUA"), false);
});


test("sama palkkakausi ja maksupäivä muodostavat saman palkkatapahtuman eri netosta huolimatta", () => {
  const base = {
    payDate: "2026-08-28",
    payPeriodStart: "2026-08-03",
    payPeriodEnd: "2026-08-16",
    grossPay: 4698.11,
    netPay: 2678.39,
    ytdTaxableIncome: 63832.82,
    withholdingPeriod: -1526.89
  };
  const changed = { ...base, netPay: 2728.39, withholdingPeriod: -1476.89 };

  assert.equal(payEventKeyFromValues(base), payEventKeyFromValues(changed));

  const a = migrateLegacyRecord(base);
  const b = migrateLegacyRecord(changed);
  const relation = classifyRecordRelation(a, b);

  assert.equal(relation.type, "same_event_conflict");
  assert.deepEqual(relation.differences.map(item => item.key).sort(), ["netPay", "withholdingPeriod"]);
});

test("sama brutto/netto/YTD ei peitä muuta saman palkkatapahtuman ristiriitaa", () => {
  const base = migrateLegacyRecord({
    payDate: "2026-08-28",
    payPeriodStart: "2026-08-03",
    payPeriodEnd: "2026-08-16",
    grossPay: 4698.11,
    netPay: 2678.39,
    ytdTaxableIncome: 63832.82,
    withholdingPeriod: -1526.89
  });
  const changed = migrateLegacyRecord({
    payDate: "2026-08-28",
    payPeriodStart: "2026-08-03",
    payPeriodEnd: "2026-08-16",
    grossPay: 4698.11,
    netPay: 2678.39,
    ytdTaxableIncome: 63832.82,
    withholdingPeriod: -1500.00
  });

  assert.equal(base.duplicateKey, changed.duplicateKey);
  const relation = classifyRecordRelation(base, changed);
  assert.equal(relation.type, "same_event_conflict");
  assert.deepEqual(relation.differences.map(item => item.key), ["withholdingPeriod"]);
});

test("täsmälleen sama palkkatapahtuma luokitellaan duplikaatiksi eikä ristiriidaksi", () => {
  const base = migrateLegacyRecord({
    payDate: "2026-08-28",
    payPeriodStart: "2026-08-03",
    payPeriodEnd: "2026-08-16",
    grossPay: 4698.11,
    netPay: 2678.39,
    ytdTaxableIncome: 63832.82,
    withholdingPeriod: -1526.89
  });
  const copy = migrateLegacyRecord(JSON.parse(JSON.stringify(base)));

  const relation = classifyRecordRelation(base, copy);
  assert.equal(relation.type, "exact_duplicate");
  assert.equal(findRecordConflict([base], copy), null);
});

test("ristiriitahaku ei vertaa muokattavaa tietuetta itseensä", () => {
  const base = migrateLegacyRecord({
    recordSchemaVersion: 1,
    id: "same-id",
    values: {
      payDate: "2026-08-28",
      payPeriodStart: "2026-08-03",
      payPeriodEnd: "2026-08-16",
      grossPay: 4698.11,
      netPay: 2678.39,
      ytdTaxableIncome: 63832.82,
      withholdingPeriod: -1526.89
    }
  });
  const edited = migrateLegacyRecord({
    ...base,
    values: { ...base.values, netPay: 2728.39 }
  });

  assert.equal(findRecordConflict([base], edited, { ignoreRecordId: base.id }), null);
});

test("rakenneprofiilin havainto- ja automaattitulkintalaskurit säilyvät backupissa", async () => {
  const text = await readFile(new URL("./fixtures/variant-a.txt", import.meta.url), "utf8");
  const record = makeRecordFromParsed(parsePayslip(text), "abc");
  const backup = makeBackup([record], {
    learnedProfiles: [{
      id: "layout-counts",
      signals: ["title:palkkalaskelma", "label:palkkakausi", "label:maksupaiva"],
      observations: 5,
      confirmations: 1,
      autoParses: 4,
      sourceProfile: "generic-text-pdf"
    }]
  });

  const [profile] = parseBackupLearnedProfiles(backup);
  assert.equal(profile.observations, 5);
  assert.equal(profile.confirmations, 1);
  assert.equal(profile.autoParses, 4);
});


test("R2-03: uuden tuonnin sama generoitu id ei saa ohittaa tapahtumaristiriitaa", () => {
  const base = migrateLegacyRecord({
    recordSchemaVersion: 1,
    id: "same-generated-id",
    values: {
      payDate: "2026-08-28",
      payPeriodStart: "2026-08-03",
      payPeriodEnd: "2026-08-16",
      grossPay: 4698.11,
      netPay: 2678.39,
      ytdTaxableIncome: 63832.82
    },
    fingerprints: ["same-fingerprint"]
  });
  const incoming = applyUserCorrections(base, { netPay: 2700 });

  const conflict = findRecordConflict([base], incoming);
  assert.equal(conflict?.type, "same_event_conflict");
  assert.deepEqual(conflict?.differences?.map(item => item.key), ["netPay"]);
});


test("R3-04: väärän sovelluksen tai tuntemattoman skeeman backup hylätään", () => {
  const good = makeBackup([migrateLegacyRecord({
    payDate: "2026-03-27",
    payPeriodStart: "2026-03-02",
    payPeriodEnd: "2026-03-15",
    grossPay: 3000,
    netPay: 1900,
    ytdTaxableIncome: 18000
  })]);

  assert.throws(() => parseBackup({ ...good, app: "Other QA application" }), /sovelluks/i);
  assert.throws(() => parseBackup({ ...good, backupSchemaVersion: 999 }), /versio|skeema/i);
});

test("R3-04: virheelliset backupin ydintyypit hylätään ennen migraatiota", () => {
  const good = makeBackup([migrateLegacyRecord({
    payDate: "2026-03-27",
    payPeriodStart: "2026-03-02",
    payPeriodEnd: "2026-03-15",
    grossPay: 3000,
    netPay: 1900,
    ytdTaxableIncome: 18000
  })]);

  const broken = structuredClone(good);
  broken.records.push(null);
  assert.throws(() => parseBackup(broken), /tietue|kelvoll/i);

  const brokenValues = structuredClone(good);
  brokenValues.records[0].values.payDate = "garbage";
  brokenValues.records[0].values.grossPay = "not-a-number";
  brokenValues.records[0].values.netPay = { bad: true };
  assert.throws(() => parseBackup(brokenValues), /payDate|grossPay|netPay|kelvoll/i);
});

test("vahvistettujen rivien tiivisteet säilyvät varmuuskopiossa, muu teksti ei", () => {
  const hash = "a".repeat(64);
  const learnedProfiles = parseBackupLearnedProfiles(makeBackup([], { learnedProfiles: [{ id: "learned-rows", signals: ["title:palkkalaskelma", "label:palkkakausi", "label:maksupaiva"], rows: [hash, "Henkilöstökerho"], readingConfirmed: true }] }));
  assert.deepEqual(learnedProfiles[0].rows, [hash]);
  assert.equal(learnedProfiles[0].readingConfirmed, true);
});
