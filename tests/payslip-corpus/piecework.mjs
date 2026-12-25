// A two-week payslip of piecework: a production premium for the same hours, overtime
// rows with only the increase, "INFO" rows and a summary that repeats the
// deductions in the plural. The structure is real, every amount is invented.
const round = value => Math.round(value * 100) / 100;
const money = value => value == null ? "" : (value < 0 ? "-" : "") + Math.abs(value).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, " ").replace(".", ",");
const total = rows => round(rows.reduce((sum, row) => sum + row[3], 0));

export function pieceworkSlip({ start, end, payDate, rate = 20, earlier = 0, extra = [], holiday = null, secondPage = false }) {
  const pay = [["13001 Palkkiotyö", 80, rate, 80 * rate], ["13101 Porakonepalkkio", 80, 3, 240], ["20040 Ylityö 100 % vrk", 4, 25, 100], ["20050 Ylityö 50 % vko", 8, 25, 100],
    ["20110 Sunnuntaityö", 4, 25, 100], ["20511 Työaikapankista käyttö", 2, 20, 40], ["20512 Työaikapankin lisäys", -2.5, 20, -50], ["30020 Iltavuorolisä", 20, 1.4, 28], ["60000 Arkipyhäkorvaus", 8, 25, 200], ...extra];
  const gross = total(pay), part = share => -round(gross * share);
  const tax = part(0.25), pension = part(0.073), unemployment = part(0.0089), union = part(0.01), fund = part(0.013);
  const deductions = round(pension + unemployment + union + fund), paid = round(gross + tax + deductions), year = round(earlier + gross);
  const row = (name, ...cells) => `<tr><td>${name}</td>${cells.map(cell => `<td class="r">${typeof cell === "string" ? cell : money(cell)}</td>`).join("")}</tr>`;
  const table = (title, rows) => `<h4>${title}</h4><table>${rows.join("")}</table>`;
  const date = iso => iso.split("-").reverse().map(Number).join(".");
  const summary = amounts => ["Ennakonpid. al. tul", "Luontoisedut", "Rahapalkka", "Ennakonpidätys", "Svpvr-maksu", "Vähennykset", "Lomarahat", "Ay-jäsenmaksut", "Työeläkemaksut", "Tyött.vak.maksut"].map((name, index) => row(name, amounts[index]));
  // The facts of the employment go on from the first page to the second one.
  const facts = `<div style="break-before:page">${table("", [row("Loma-ansio", 53000), row("Loma-KTA", 28), row("ATP"), row("TKP", rate), row("KTA", 25), row("Palkkaryhmä", "Palkkaryhmä A"), row("TVR/VL", "TVR8"),
    row("TKO", 16.6), row("HKO-%", 15), row("PP", 20.2), row("TAS-kertymä/kausi", 107.1), row("TAS-kertymä saldo", 110), row("TAS-vapaa pidetty h", 8)])}
    ${table("Lomapäivät", [row("Lomaoikeus", 30), row("Lomat pid", 24), row("Lomat jälj", 6)])}</div>`;
  const html = `<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:12mm}body{font:8pt sans-serif}table{width:100%;border-collapse:collapse}h4{margin:6px 0 0}.r{text-align:right;white-space:nowrap}</style>
    <h4>PALKKALASKELMA/PALKKATODISTUS</h4>
    ${table("Perustiedot", [row("Palkkakausi", `${date(start)} - ${date(end)}`), row("Maksupäivä", date(payDate)), row("Maksetaan", paid)])}
    <table>${row("<b>Erittely</b>", "", "<b>Yksiköt</b>", "<b>A-Hinta</b>", "<b>Summa</b>")}
    ${pay.map(([name, ...cells]) => row(name, null, ...cells)).join("")}
    ${row("65262 INFO Työajanlyhennysvapaa (palkaton)", null, 8, 25, 200)}
    ${row("90000 Ennakonpidätys", year, 14, null, tax)}${row("90100 Työeläkemaksu TyEL", 7.3, null, gross, pension)}${row("90200 Työttömyysvakuutusmaksu", 0.89, null, gross, unemployment)}
    ${row("90400 Ay-jäsenmaksu", 1, null, gross, union)}${row("90920 Sairauskassa", 1.3, null, gross, fund)}${row("99050 TAS-lisä 6,3% info", 6.3, 68, 25, 107.1)}</table>
    ${table("Kertymä palkkakaudelta", [...summary([gross, null, gross, tax, round(gross * 0.0088), deductions, holiday, union, pension, unemployment]), row("Maksetaan", paid)])}
    ${table("Kertymä vuoden alusta", summary([year, null, year, -round(year * 0.25), round(year * 0.0088), -round(year * 0.1049), null, -round(year * 0.01), -round(year * 0.073), -round(year * 0.0089)]))}
    ${table("Verotiedot", [row("Perusprosentti (0 - 86 000,00€)", "25,0%"), row("Lisäprosentti", "49,5%")])}
    ${table("Palkkatiedot", [row("Loma-ansio", 53000), row("Loma-KTA", 28), row("TKP", rate), row("KTA", 25), row("PP", 20.2), row("TAS-kertymä saldo", 110)])}${secondPage ? facts : ""}`;
  return { html, gross, paid, year };
}
