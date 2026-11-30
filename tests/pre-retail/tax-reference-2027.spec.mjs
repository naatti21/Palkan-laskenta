import {test,expect} from "@playwright/test";

const planner = page => page.frameLocator("#plannerFrame");
async function open(page) {
  await page.goto("/");
  await expect(page.getByRole("button",{name:"Laskuri"})).toBeEnabled();
  await page.getByRole("button",{name:"Laskuri"}).click();
  await expect(planner(page).locator("#planYear")).toBeVisible();
}

test("Pre-retail year 2027 uses projected 2027 gross and tax rate, not a 2026 relabel",async({page})=>{
  await page.setViewportSize({width:360,height:860});
  await open(page);
  const frame=planner(page);
  await frame.locator("#planYear").fill("2027");
  await frame.locator("#baseGross").fill("51600");
  await expect(frame.locator("#netref26YearBadge")).toContainText("2027 ENNAKKOARVIO");
  await expect(frame.locator("#netref26GrossAnnual")).toHaveText("51 600 €");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("36 688 €");
  await expect(frame.locator("#netref26YearWarning")).toContainText("ennakkoarvio");
  await expect(frame.locator("#netref26SourceLink")).toHaveAttribute("href",/palkansaajan-veroprosentin-muutos-2027_201126\.pdf/);
  await expect(frame.locator("#betaProgressTitle")).toContainText("Veroprogressio 2027");
  await expect(frame.locator("#betaProgressMarginalLegend")).toContainText("Pistevälin lisäveroaste");
  await expect(frame.locator("#betaProgressSource")).toHaveAttribute("href",/muutos-2027_201126\.pdf/);
  await expect(frame.locator("#betaProgressChart svg")).toBeVisible();
  await expect(frame.locator("#betaCCompare")).toContainText("2027");
  await expect(frame.locator("#betaABYearA")).not.toHaveText("–");
  expect(await frame.locator(".beta-progress").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});

test("2026 remains unchanged and 2027 switches back without stale data or double deductions",async({page})=>{
  await open(page);
  const frame=planner(page);
  await frame.locator("#planYear").fill("2026");
  await frame.locator("#baseGross").fill("52000");
  await expect(frame.locator("#netref26YearBadge")).toHaveText("2026 viitearvio");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("36 363 €");
  await expect(frame.locator("#betaProgressTitle")).toContainText("Veroprogressio 2026");
  await expect(frame.locator("#betaProgressMarginalLegend")).toHaveText("Marginaalivero");
  await frame.locator("#planYear").fill("2027");
  await frame.locator("#baseGross").fill("51600");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("36 688 €");
  await expect(frame.locator("#betaProgressTitle")).toContainText("Veroprogressio 2027");
  await frame.locator("#planYear").fill("2026");
  await frame.locator("#baseGross").fill("52000");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("36 363 €");
});

test("2027 source interval and rounded-rate model never extrapolate unsupported annual income",async({page})=>{
  await open(page);
  const frame=planner(page);
  await frame.locator("#planYear").fill("2027");
  await frame.locator("#baseGross").fill("20640");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("18 679 €");
  await frame.locator("#baseGross").fill("129000");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("73 788 €");
  await frame.locator("#baseGross").fill("130000");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("–");
  await expect(frame.locator("#netref26Summary")).toContainText("alueen ulkopuolella");
  await frame.locator("#baseGross").fill("20000");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("–");
  await frame.locator("#planYear").fill("2026");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText("17 987 €");
});

test("2027 A/B cash-flow inputs remain independent from published C tax reference",async({page})=>{
  await open(page);
  const frame=planner(page);
  await frame.locator("#planYear").fill("2027");
  await frame.locator("#baseGross").fill("51600");
  await frame.locator("#weekendGross").fill("1000");
  await frame.locator("#betaWeekendsA").fill("3");
  await frame.locator("#betaWeekendsB").fill("9");
  await expect(frame.locator("#betaProgressChart svg")).toBeVisible();
  const before=await frame.locator("#betaABYearA").textContent();
  const refBefore=await frame.locator("#netref26NetAnnual").textContent();
  await frame.locator("#rateA").fill("41");
  await expect(frame.locator("#betaABYearA")).not.toHaveText(before?.trim()||"–");
  await expect(frame.locator("#netref26NetAnnual")).toHaveText(refBefore?.trim()||"–");
  await expect(frame.locator("#betaProgressTitle")).toContainText("2027");
});
