// The table of right answers. It is written from the calculations and from the
// values read by hand from the public models, never from what the app read.
const KEYS = ["payDate", "payPeriodStart", "payPeriodEnd", "grossPay", "netPay", "ytdTaxableIncome", "withholdingPeriod", "withholdingYtd"];

export const rule = item => item.expect === "rejected" ? "hylättävä" : item.mustAsk ? "kysyttävä" : "saa tallentaa";

export function toCsv(cases) {
  const cell = value => value == null ? "" : typeof value === "number" ? value.toFixed(2) : `"${value.replaceAll('"', '""')}"`;
  return [["id", "alkuperä", "ryhmä", "sääntö", ...KEYS].join(";"),
    ...cases.map(item => [item.id, item.origin, item.group, rule(item), ...KEYS.map(key => item.truth?.[key])].map(cell).join(";"))].join("\n") + "\n";
}
