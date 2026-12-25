import { test, expect } from "@playwright/test";
import { pieceworkSlip } from "../payslip-corpus/piecework.mjs";

const iso = time => new Date(time).toISOString().slice(0, 10);
const DAY = 86400000;
// Two-week periods from Monday 5.1.2026, paid on the Friday after. The fourth is
// left out, and the pay rises in the fifth.
function slips(count = 7) {
  let earlier = 0;
  return Array.from({ length: count }, (_, index) => {
    const start = Date.UTC(2026, 0, 5) + index * 14 * DAY;
    const slip = pieceworkSlip({ start: iso(start), end: iso(start + 13 * DAY), payDate: iso(start + 18 * DAY), rate: index < 4 ? 20 : 20.5, earlier, extra: index === 2 ? [["40000 Tulospalkkio", 80, 5, 400]].map(row => [row[0], null, null, row[3]]) : [] });
    earlier = slip.year;
    return slip;
  }).filter((slip, index) => index !== 3);
}

test("basic pay is concluded from the payslips, nothing is asked, and the user can decide otherwise", async ({ page, context }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00+02:00"));
  await page.goto("/index.html");
  await expect(page.locator("#pdfInput")).toBeEnabled();
  const paper = await context.newPage();
  for (const slip of slips()) {
    await paper.setContent(slip.html);
    const buffer = await paper.pdf({ preferCSSPageSize: true });
    await page.evaluate(() => { document.querySelector("#status").textContent = ""; });
    await page.locator("#pdfInput").setInputFiles({ name: "synteettinen.pdf", mimeType: "application/pdf", buffer });
    await expect(page.locator("#status")).not.toHaveText(/^$|^Luetaan/);
    await expect(page.locator("#reviewSection")).toBeHidden();
    await page.locator("#betaImportWorkspace").press("Escape");
    await expect(page.locator("#betaImportWorkspace")).toBeHidden();
  }
  await paper.close();
  await page.locator(".tabs").getByRole("button", { name: "Analyysi", exact: true }).click();
  await page.locator(".beta-topic-nav").getByRole("button", { name: "Palkat", exact: true }).click();
  const card = page.locator("#basePay");
  await expect(card).toContainText("Laskelmia mukana6 / 6");
  await expect(card).toContainText("23,50 €/h");
  await expect(card).toContainText("+0,50 €/h alkaen 23.1.2026");
  // The missing payslip is known to the cent from the total of the year.
  await expect(card).toContainText(/Palkkapäivien 20\.2\.2026 ja 20\.3\.2026 välistä puuttuu 2\s358,00\s€ bruttopalkkaa/);
  await expect(page.locator("#payRowCheck")).toContainText("Kaikki rivit löytyivät: 6 laskelmaa");
  await card.getByText("Näin uusin laskelma laskettiin").click();
  // 1640 + 240 − 12 × 23,50 + 200 − 10
  await expect(card).toContainText(/Perusansio1\s788,00/);
  const premium = card.getByLabel(/^Porakonepalkkio/), bonus = card.getByLabel(/^Tulospalkkio/);
  await expect(premium.locator("option:checked")).toHaveText("Päätelty: kuuluu peruspalkkaan");
  await expect(bonus.locator("option:checked")).toHaveText("Päätelty: bonus");
  // The sticky bars would cover the card in the pictures.
  if (process.env.PRE_RETAIL_EVIDENCE_DIR) await page.addStyleTag({ content: ".beta-topic-nav, .tabs { position: static !important; }" });
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.PRE_RETAIL_EVIDENCE_DIR) await page.locator("section.card:has(#basePay)").screenshot({ path: `${process.env.PRE_RETAIL_EVIDENCE_DIR}/basePay-${width}.png` });
  }
  await premium.selectOption("incentive");
  await expect(card).toContainText("20,50 €/h");
  await expect(card).toContainText("Sinä päätit tämän.");
  await card.getByLabel(/^Porakonepalkkio/).selectOption("base_premium");
  await expect(card).toContainText("23,50 €/h");
  await card.getByLabel(/^Porakonepalkkio/).selectOption("");
  await expect(card.getByLabel(/^Porakonepalkkio/).locator("option:checked")).toHaveText("Päätelty: kuuluu peruspalkkaan");
  expect(errors).toEqual([]);
});

test("a holiday bonus counts once in Analyysi and in Laskuri although the summary repeats it", async ({ page, context }) => {
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00+02:00"));
  await page.goto("/index.html");
  await expect(page.locator("#pdfInput")).toBeEnabled();
  const paper = await context.newPage();
  await paper.setContent(pieceworkSlip({ start: "2026-06-01", end: "2026-06-14", payDate: "2026-06-19", earlier: 20000, holiday: 3360, extra: [["55001 Lomapalkka", 80, 28, 2240], ["55301 Lomaraha", 50, 2240, 1120]] }).html);
  await page.locator("#pdfInput").setInputFiles({ name: "synteettinen.pdf", mimeType: "application/pdf", buffer: await paper.pdf({ preferCSSPageSize: true }) });
  await expect(page.locator("#status")).not.toHaveText(/^$|^Luetaan/);
  await expect(page.locator("#reviewSection")).toBeHidden();
  await page.locator("#betaImportWorkspace").press("Escape");
  await expect(page.frameLocator("#plannerFrame").locator("#holiday")).toHaveValue("1120");
  await page.locator(".tabs").getByRole("button", { name: "Analyysi", exact: true }).click();
  await expect(page.locator("#payRowHighlights")).toContainText(/Lomaraha1\s120,00/);
  await expect(page.locator("#payRowHighlights")).toContainText(/Lomapalkka2\s240,00/);
});

test("facts on the second page are not pay, and two dated holiday rows are both read", async ({ page, context }) => {
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00+02:00"));
  await page.goto("/index.html");
  await expect(page.locator("#pdfInput")).toBeEnabled();
  const paper = await context.newPage();
  await paper.setContent(pieceworkSlip({ start: "2026-06-15", end: "2026-06-28", payDate: "2026-07-03", earlier: 20000, holiday: 2240, secondPage: true,
    extra: [["55001 Lomapalkka 15.6.2026 - 21.6.2026", 80, 28, 2240], ["55001 Lomapalkka 22.6.2026 - 5.7.2026", 80, 28, 2240], ["55301 Lomaraha", 50, 4480, 2240]] }).html);
  await page.locator("#pdfInput").setInputFiles({ name: "synteettinen.pdf", mimeType: "application/pdf", buffer: await paper.pdf({ preferCSSPageSize: true }) });
  await expect(page.locator("#status")).not.toHaveText(/^$|^Luetaan/);
  await expect(page.locator("#reviewSection")).toBeHidden();
  await page.locator("#betaImportWorkspace").press("Escape");
  await expect(page.frameLocator("#plannerFrame").locator("#holiday")).toHaveValue("2240");
  await page.locator(".tabs").getByRole("button", { name: "Analyysi", exact: true }).click();
  await expect(page.locator("#payRowCheck")).toContainText("Kaikki rivit löytyivät: 1 laskelma");
  await expect(page.locator("#payRowHighlights")).toContainText(/Lomapalkka4\s480,00/);
});
