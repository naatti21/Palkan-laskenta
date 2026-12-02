import {test,expect} from "@playwright/test";

const frame = page => page.frameLocator("#plannerFrame");
async function open(page) {
  await page.goto("/");
  await page.getByRole("button",{name:"Laskuri"}).click();
  await expect(frame(page).locator("#planYear")).toBeVisible();
}

test("2027 official Vero salary examples produce exact net after separate 8.04% premiums",async({page})=>{
  await page.setViewportSize({width:360,height:860});
  await open(page);
  const p=frame(page);
  await p.locator("#planYear").fill("2027");
  await p.locator("#baseGross").fill("50000");
  await expect(p.locator("#netref26YearBadge")).toContainText("2027 VEROTTAJAN ESIMERKKI");
  await expect(p.locator("#netref26GrossAnnual")).toHaveText("50 000 €");
  // Official example wage tax 8,893.09 + separate employee contributions 8.04%.
  // 50,000 - 8,893.09 - 4,020.00 = 37,086.91 => rounded 37,087 euros.
  await expect(p.locator("#netref26NetAnnual")).toHaveText("37 087 €");
  await expect(p.locator("#netref26YearWarning")).toContainText("HELSINKI");
  await expect(p.locator("#netref26SourceLink")).toHaveAttribute("href",/palkan-el/i);
  await expect(p.locator("#betaProgressTitle")).toContainText("Veroprogressio 2027");
  await expect(p.locator("#betaProgressMarginalLegend")).toContainText("Pistevälin lisäveroaste");
  await expect(p.locator("#betaProgressCaveat")).toContainText("8,04");
  await expect(p.locator("#betaProgressSource")).toHaveAttribute("href",/palkan-el/i);
  await expect(p.locator("#betaProgressChart svg")).toBeVisible();
  await expect(p.locator("#betaCCompare")).toContainText("2027");
  await expect(p.locator("#betaABYearA")).not.toHaveText("–");
  expect(await p.locator(".beta-progress").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});

test("year change 2026 ↔ 2027 updates C and progress without 2026 reference masquerading as 2027",async({page})=>{
  await open(page);
  const p=frame(page);
  await p.locator("#planYear").fill("2026");
  await p.locator("#baseGross").fill("52000");
  await expect(p.locator("#netref26YearBadge")).toHaveText("2026 viitearvio");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("36 363 €");
  await expect(p.locator("#betaProgressTitle")).toContainText("Veroprogressio 2026");
  await expect(p.locator("#betaProgressMarginalLegend")).toHaveText("Marginaalivero");
  await p.locator("#planYear").fill("2027");
  await p.locator("#baseGross").fill("50000");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("37 087 €");
  await expect(p.locator("#betaProgressTitle")).toContainText("Veroprogressio 2027");
  await p.locator("#planYear").fill("2026");
  await p.locator("#baseGross").fill("52000");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("36 363 €");
});

test("official 2027 example range is 10,000–70,000 annual gross with no extrapolation",async({page})=>{
  await open(page);
  const p=frame(page);
  await p.locator("#planYear").fill("2027");
  await p.locator("#baseGross").fill("10000");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("9 196 €");
  await p.locator("#baseGross").fill("20000");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("18 126 €");
  await p.locator("#baseGross").fill("70000");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("47 330 €");
  await p.locator("#baseGross").fill("70001");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("–");
  await expect(p.locator("#netref26Summary")).toContainText("alueen ulkopuolella");
  await p.locator("#baseGross").fill("9999");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("–");
  await p.locator("#planYear").fill("2026");
  await p.locator("#baseGross").fill("20000");
  await expect(p.locator("#netref26NetAnnual")).toHaveText("17 987 €");
});

test("2027 A/B cash-flow card assumptions remain separate from public C example",async({page})=>{
  await open(page);
  const p=frame(page);
  await p.locator("#planYear").fill("2027");
  await p.locator("#baseGross").fill("50000");
  await p.locator("#weekendGross").fill("1000");
  await p.locator("#betaWeekendsA").fill("3");
  await p.locator("#betaWeekendsB").fill("9");
  await expect(p.locator("#betaProgressChart svg")).toBeVisible();
  const cash=await p.locator("#betaABYearA").textContent();
  const reference=await p.locator("#netref26NetAnnual").textContent();
  await p.locator("#rateA").fill("41");
  await expect(p.locator("#betaABYearA")).not.toHaveText(cash?.trim()||"–");
  await expect(p.locator("#netref26NetAnnual")).toHaveText(reference?.trim()||"–");
  await expect(p.locator("#betaProgressTitle")).toContainText("2027");
});

test("pre-retail black theme uses high contrast and only semantic accents",async({page})=>{
  await page.setViewportSize({width:360,height:800});
  await open(page);
  const main=await page.evaluate(()=>{
    const body=getComputedStyle(document.body),active=getComputedStyle(document.querySelector(".tabs .tab.active"));
    const card=getComputedStyle(document.querySelector(".card"));
    return {bodyBg:body.backgroundColor,bodyText:body.color,cardBg:card.backgroundColor,
      activeBg:active.backgroundColor,activeText:active.color};
  });
  expect(main.bodyBg).toBe("rgb(9, 9, 11)");
  expect(main.bodyText).toBe("rgb(250, 250, 250)");
  expect(main.cardBg).toBe("rgb(23, 24, 27)");
  expect(main.activeText).toBe("rgb(255, 255, 255)");
  const planner=await frame(page).locator("body").evaluate(node=>{
    const css=getComputedStyle(node);
    const card=getComputedStyle(document.getElementById("betaAnnualABSummary"));
    return {background:css.backgroundColor,text:css.color,cardBg:card.backgroundColor};
  });
  expect(planner.background).toBe("rgb(9, 9, 11)");
  expect(planner.text).toBe("rgb(250, 250, 250)");
  expect(planner.cardBg).toBe("rgb(23, 24, 27)");
});
