import {test,expect} from "@playwright/test";

const planner=page=>page.frameLocator("#plannerFrame");

async function openCalculator(page){
  await page.goto("/");
  await page.getByRole("button",{name:"Laskuri"}).click();
  await expect(planner(page).locator("#planYear")).toBeVisible();
}

test("Pre-retail shell and calculator use neutral near-black high-contrast palette",async({page})=>{
  await page.setViewportSize({width:360,height:800});
  await openCalculator(page);
  const main=await page.evaluate(()=>{
    const css=node=>getComputedStyle(node);
    const bg=node=>css(node).backgroundColor;
    const tokens=css(document.documentElement);
    const active=document.querySelector(".tabs .tab.active");
    return {body:bg(document.body),text:css(document.body).color,
      card:bg(document.querySelector(".card")),
      tabs:bg(document.querySelector(".tabs")),
      activeText:css(active).color,
      canvasToken:tokens.getPropertyValue("--retail-canvas").trim(),
      borderToken:tokens.getPropertyValue("--retail-edge").trim(),
      positiveToken:tokens.getPropertyValue("--retail-positive").trim()};
  });
  expect(main.body).toBe("rgb(9, 9, 11)");
  expect(main.text).toBe("rgb(250, 250, 250)");
  expect(main.card).toBe("rgb(23, 24, 27)");
  expect(main.tabs).toBe("rgb(16, 17, 20)");
  expect(main.activeText).toBe("rgb(255, 255, 255)");
  expect(main.canvasToken).toBe("#09090b");
  expect(main.borderToken).toBe("#484a52");
  expect(main.positiveToken).toBe("#70e0a1");
  const inner=await planner(page).locator("body").evaluate(node=>{
    const css=getComputedStyle(node);
    const cards=getComputedStyle(document.getElementById("betaAnnualABSummary"));
    return {background:css.backgroundColor,text:css.color,card:cards.backgroundColor};
  });
  expect(inner).toEqual({background:"rgb(9, 9, 11)",text:"rgb(250, 250, 250)",card:"rgb(23, 24, 27)"});
  const manifest=await page.request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const metadata=await manifest.json();
  expect(metadata.theme_color).toBe("#09090b");
  expect(metadata.background_color).toBe("#09090b");
});

test("Dark theme keeps calculator and navigation inside 320–430px phones",async({page})=>{
  for(const width of [320,360,390,430]){
    await page.setViewportSize({width,height:800});
    await openCalculator(page);
    const inner=planner(page);
    await inner.locator("#baseGross").fill("52000");
    await inner.locator("#planYear").fill("2026");
    await expect(inner.locator("#netref26NetAnnual")).toHaveText("36 363 €");
    const sizes=await inner.locator("body").evaluate(()=>({
      viewport:innerWidth, scroll:document.documentElement.scrollWidth,
      planner:document.getElementById("betaAnnualABSummary").scrollWidth,
      plannerWidth:document.getElementById("betaAnnualABSummary").clientWidth
    }));
    expect(sizes.scroll,{width,sizes}).toBeLessThanOrEqual(sizes.viewport+1);
    expect(sizes.planner,{width,sizes}).toBeLessThanOrEqual(sizes.plannerWidth+1);
    const outer=await page.evaluate(()=>({
      viewport:innerWidth, scroll:document.documentElement.scrollWidth
    }));
    expect(outer.scroll,{width,outer}).toBeLessThanOrEqual(outer.viewport+1);
  }
});
