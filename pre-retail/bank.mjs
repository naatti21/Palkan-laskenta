import { balanceAt, formatBalanceMinutes, normalizeBankAnchor, parseBalanceMinutes, reconcile, validIsoDay } from "../bank-ledger.js";
import { projectPayroll } from "../model.js";
import { bankMoves } from "../pay-rows.js";
import { addBankAnchor, correctBankAnchor, getBankAnchors, removeBankAnchor } from "../storage.js";
import { localIso } from "./home-model.mjs";
import { showMissingRows, yearRecords } from "./pay-rows-view.mjs";

const el = id => document.getElementById(id);
const day = iso => iso.split("-").map(Number).reverse().join(".");
const range = ({start, end}) => start === end ? day(start) : day(start) + "–" + day(end);
const signed = minutes => (minutes > 0 ? "+" : "") + formatBalanceMinutes(minutes);

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text != null) item.textContent = text;
  return item;
}
function line(name, value) {
  const row = node("div", "insight-line");
  row.append(node("span", "", name), node("strong", "", value));
  return row;
}

/** Bank entries by pay period, or a reason why they cannot be used. */
export function periodMoves(records) {
  const { active, unresolved } = projectPayroll(records);
  if (unresolved.length) return { moves: [], problem: "Historiassa on ratkaisematon palkkatapahtuma. Ratkaise se ensin, jotta kirjauksia ei lasketa kahdesti." };
  const all = bankMoves(active);
  const sources = new Set(all.filter(move => move.found).map(move => move.record.incomeSourceId ?? null));
  if (sources.size > 1) return { moves: [], problem: "Pankkirivejä on useasta tulolähteestä. Saldoa ei lasketa, koska jokaisella työnantajalla on oma pankkinsa." };
  // Another employer's payslips would hide a missing one of this employer.
  const own = sources.size ? all.filter(move => sources.has(move.record.incomeSourceId ?? null)) : all;
  return { moves: own.map(({ record, add, use, unknown }) => ({ start: record.values.payPeriodStart, end: record.values.payPeriodEnd, add, use, unknown })), problem: null };
}

/** What the calculation could not take into account, in plain words. */
export function balanceNotes(result) {
  const notes = [];
  for (const move of result.partial) {
    const entries = [move.add ? formatBalanceMinutes(Math.round(move.add * 60)) + " pankkiin" : null, move.use ? formatBalanceMinutes(Math.round(move.use * 60)) + " pankista" : null].filter(Boolean).join(" ja ");
    notes.push(`Palkkakausi ${range(move)} on vain osittain mukana, joten sen kirjauksia ei laskettu${entries ? " (" + entries + ")" : ""}.`);
  }
  if (result.gaps.length) notes.push(`Laskelma puuttuu ajalta ${result.gaps.map(range).join(", ")}. Sen ajan kirjaukset eivät ole mukana.`);
  if (result.unknown) notes.push(`${result.unknown} laskelman pankkirivistä ei saatu tunteja.`);
  if (result.undated) notes.push(`${result.undated} laskelmasta puuttuu palkkakausi.`);
  return notes;
}

export function installBank() {
  const target = el("bankTargetDate"), form = el("bankForm");
  let records = [], anchors = [], editing = null, chosen = false, armed = null;

  function render() {
    const { moves, problem } = periodMoves(records);
    const ends = moves.map(move => move.end).filter(validIsoDay).sort();
    const newest = anchors.at(-1)?.asOfDate;
    // By default the last day that the payslips tell about.
    if (!chosen) target.value = [ends.at(-1), newest].filter(Boolean).sort().at(-1) ?? localIso(new Date());
    const host = el("bankBalance");
    host.replaceChildren();
    if (!anchors.length) host.append(node("p", "muted", "Kirjaa ensin yksi saldo, jonka näet työaikajärjestelmästä. Sen jälkeen sovellus laskee saldon laskelmien riveistä mille tahansa myöhemmälle päivälle."));
    else if (problem) host.append(node("p", "pay-row-notice", problem));
    else if (validIsoDay(target.value)) {
      const result = balanceAt(anchors, moves, target.value);
      if (!result) host.append(node("p", "muted", `Ennen päivää ${day(target.value)} ei ole vahvistettua saldoa. Valitse myöhempi päivä tai kirjaa vanhempi saldo.`));
      else {
        const notes = balanceNotes(result);
        const answer = node("p", "bank-answer");
        answer.append(node("strong", "", formatBalanceMinutes(result.expected)),
          node("span", "", result.from.asOfDate === result.date ? "Vahvistettu saldo" : notes.length ? "Laskettu saldo, tiedoissa puutteita" : "Laskettu saldo"));
        host.append(answer);
        if (result.from.asOfDate !== result.date) host.append(
          line("Vahvistettu " + day(result.from.asOfDate), formatBalanceMinutes(result.from.balanceMinutes)),
          line("Siirretty pankkiin", signed(result.added)), line("Käytetty pankista", signed(-result.used)));
        for (const note of notes) host.append(node("p", "pay-row-notice", note));
      }
    }

    const history = el("bankAnchors");
    history.replaceChildren();
    if (!anchors.length) history.append(node("p", "muted", "Ei vielä kirjattuja saldoja."));
    for (const anchor of [...anchors].reverse()) {
      const row = node("div", "bank-anchor");
      const text = node("div");
      text.append(node("strong", "", formatBalanceMinutes(anchor.balanceMinutes)),
        node("span", "", [day(anchor.asOfDate), anchor.corrections.length ? "korjattu" : "", anchor.note].filter(Boolean).join(" · ")));
      const check = problem ? null : reconcile(anchors, moves, anchor);
      if (check) {
        const notes = balanceNotes(check);
        const verdict = node("p", check.difference ? "bank-difference" : "bank-match", check.difference
          ? `Laskelmien mukaan ${formatBalanceMinutes(check.expected)}. Ero ${signed(check.difference)}.`
          : "Täsmää laskelmien kanssa.");
        text.append(verdict);
        if (check.difference) text.append(node("p", "muted", notes.length ? notes.join(" ")
          : "Kaikki laskelmat ovat mukana. Ero voi johtua siitä, että siirto näkyy vasta seuraavalla laskelmalla tai että pankin tunnit lasketaan eri kertoimella. Kysy erittely palkanlaskennasta."));
      }
      const edit = node("button", "secondary", "Korjaa");
      edit.type = "button";
      edit.setAttribute("aria-label", "Korjaa saldo " + day(anchor.asOfDate));
      edit.addEventListener("click", () => open(anchor));
      const remove = node("button", "secondary", armed === anchor.id ? "Vahvista poisto" : "Poista");
      remove.type = "button";
      remove.setAttribute("aria-label", remove.textContent + " " + day(anchor.asOfDate));
      remove.addEventListener("click", async () => {
        if (armed !== anchor.id) { armed = anchor.id; render(); return; }
        armed = null;
        await run(async () => { anchors = await removeBankAnchor(anchor.id); el("bankStatus").textContent = "Saldo poistettu."; });
      });
      const actions = node("div", "bank-anchor-actions");
      actions.append(edit, remove);
      row.append(text, actions);
      history.append(row);
    }
  }

  async function run(action) {
    try { await action(); render(); } catch (error) { el("bankStatus").textContent = error.message; }
  }
  function open(anchor = null) {
    editing = anchor?.id ?? null;
    armed = null;
    const minutes = Math.abs(anchor?.balanceMinutes ?? 0);
    el("bankFormTitle").textContent = anchor ? "Korjaa saldo" : "Kirjaa saldo";
    el("bankBalanceInput").value = anchor ? `${anchor.balanceMinutes < 0 ? "-" : ""}${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}` : "";
    el("bankDateInput").value = anchor?.asOfDate ?? localIso(new Date());
    el("bankNoteInput").value = anchor?.note ?? "";
    el("bankFormStatus").textContent = el("bankStatus").textContent = "";
    form.hidden = false;
    el("bankOpenForm").hidden = true;
    el("bankBalanceInput").focus();
  }
  function close() {
    editing = null;
    form.hidden = true;
    el("bankOpenForm").hidden = false;
  }

  target.addEventListener("change", () => { chosen = Boolean(target.value); render(); });
  el("bankOpenForm").addEventListener("click", () => open());
  el("bankCancelButton").addEventListener("click", () => { close(); el("bankOpenForm").focus(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const at = new Date().toISOString();
      const asOfDate = el("bankDateInput").value;
      const twin = anchors.find(anchor => anchor.asOfDate === asOfDate && anchor.id !== editing);
      if (twin) throw new Error("Tälle päivälle on jo saldo. Korjaa sitä listasta.");
      if (asOfDate > localIso(new Date())) throw new Error("Saldon päivä ei voi olla tulevaisuudessa.");
      const values = { asOfDate, balanceMinutes: parseBalanceMinutes(el("bankBalanceInput").value), source: "time-system", note: el("bankNoteInput").value.trim() };
      anchors = editing ? await correctBankAnchor(editing, values, at)
        : await addBankAnchor(normalizeBankAnchor({ id: "bank-" + crypto.randomUUID(), ...values, recordedAt: at, corrections: [] }));
      close();
      el("bankStatus").textContent = "Saldo tallennettu tälle laitteelle.";
      render();
    } catch (error) { el("bankFormStatus").textContent = error.message; }
  });

  document.addEventListener("compact-payments", async ({ detail }) => {
    records = detail.records;
    showMissingRows(el("bankMissingRows"), yearRecords(records, detail.year));
    await run(async () => { anchors = await getBankAnchors(); });
  });
}
