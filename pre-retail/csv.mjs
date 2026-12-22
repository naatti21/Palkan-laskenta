import { projectPayroll } from "../model.js";

const COLUMNS = ["Maksupäivä", "Palkkakausi alkaa", "Palkkakausi päättyy", "Tulolähde",
  "Brutto €", "Netto €", "Ennakonpidätys €", "Ylityötunnit", "Tila"];

function text(value) {
  let result = String(value ?? "");
  // A spreadsheet would run a name that starts like a formula.
  if (/^[=+\-@\t\r]/.test(result)) result = "'" + result;
  return /[";\r\n]/.test(result) ? '"' + result.replaceAll('"', '""') + '"' : result;
}
const number = value => typeof value === "number" && Number.isFinite(value) ? String(value).replace(".", ",") : "";
const euros = value => typeof value === "number" && Number.isFinite(value) ? value.toFixed(2).replace(".", ",") : "";

/** Payslips as a table for Finnish Excel: semicolons, decimal commas and a BOM. */
export function payrollCsv(records, sourceName = id => id || "") {
  const {visible, unresolved} = projectPayroll(records);
  const rows = [...visible].sort((a, b) =>
    String(a.values?.payDate || "").localeCompare(String(b.values?.payDate || "")));
  const lines = rows.map(row => {
    const v = row.values || {};
    return [text(v.payDate), text(v.payPeriodStart), text(v.payPeriodEnd), text(sourceName(row.incomeSourceId)),
      euros(v.grossPay), euros(v.netPay), euros(v.withholdingPeriod), number(v.overtimeHours),
      unresolved.includes(row) ? "Ratkaisematon" : "Laskennassa"].join(";");
  });
  return "\ufeff" + [COLUMNS.join(";"), ...lines].join("\r\n") + "\r\n";
}
