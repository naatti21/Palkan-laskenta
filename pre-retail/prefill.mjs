// Palkka Retail: what Laskuri fills from payslips beyond the shared planner's
// own suggestions (base pay, holiday pay, hourly rate, KTA, other deductions).
//
// Pure: takes the planner's history summary (PalkkaPlannerHistory.historySuggestions)
// and returns field values. The caller writes them only into fields the user
// has not changed, and every value stays editable.

const round2 = value => Math.round(value * 100) / 100;
const fiDate = iso => iso.split("-").reverse().map(part => String(Number(part))).join(".");
const pct = value => String(round2(value)).replace(".", ",") + " %";
const eur = value => Math.round(value).toLocaleString("fi-FI") + " €";

// Same evidence bar as the planner's own weekend proposal: one income source,
// hourly wage model, at least 3 hourly and 1 KTA observation.
export function weekendEvidence(history) {
  return !!history && history.comparable && history.wageModel === "hourly" &&
    history.rateSamples >= 3 && history.ktaSamples >= 1 &&
    history.avgHourlyRate > 0 && history.ktaRate > 0;
}

// Returns groups of fields that are filled together, each with its note.
export function prefillFromHistory(history, estimateWeekend) {
  const groups = [];
  const card = history?.taxCard;
  if (card && Number.isFinite(card.rate) && Number.isFinite(card.limit) && card.limit > 0) {
    const fields = {limitA: card.limit, rateA: card.rate};
    if (Number.isFinite(card.additional)) fields.extraA = card.additional;
    groups.push({ids: ["limitA", "rateA", "extraA"], fields, note: `verokortti A palkkalaskelmasta ${fiDate(card.payDate)} (${pct(card.rate)}` +
      (Number.isFinite(card.additional) ? ` / ${pct(card.additional)}` : "") + `, tuloraja ${eur(card.limit)})`});
  }
  if (weekendEvidence(history) && typeof estimateWeekend === "function") {
    try {
      const estimate = estimateWeekend(8, 8, round2(history.avgHourlyRate), round2(history.ktaRate));
      if (estimate?.gross > 0 && estimate.gross < 100000) {
        groups.push({ids: ["weekendGross"], fields: {weekendGross: round2(estimate.gross)},
          note: `16 h viikonlopun brutto ${eur(estimate.gross)} (arvio 8 + 8 h tuntipalkasta ja KTA:sta)`});
      }
    } catch { /* no estimate: the user fills the weekend gross */ }
  }
  return groups;
}
