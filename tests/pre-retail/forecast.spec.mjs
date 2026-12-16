import { test, expect } from "@playwright/test";

const tab = (page, name) => page.getByRole("button", {name, exact: true});

async function openPlanner(page) {
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00+02:00"));
  await page.setViewportSize({width: 360, height: 800});
  await page.goto("/");
  await expect(page.locator("#dashboardYear option").first()).toBeAttached();
  await tab(page, "Laskuri").click();
  const frame = page.frameLocator("#plannerFrame");
  await frame.locator("#planYear").fill("2026");
  await frame.locator("#baseGross").fill("35000");
  await frame.locator("#weekendGross").fill("1000");
  for (const id of ["holiday", "bonus", "other", "raise"]) await frame.locator("#" + id).fill("0");
  await frame.locator("#limitA").fill("43000");
  await frame.locator("#betaWeekendsA").fill("3");
  return frame;
}

test("Laskuri headline chart reads A, B and C by tap and arrow keys", async ({page}) => {
  const frame = await openPlanner(page);
  const chart = frame.locator("#retailHeadlineChart");
  await expect(chart.locator("polyline")).toHaveCount(3);
  await expect(chart.locator(".retail-chart-readout")).toContainText("3 työviikonloppua");
  await expect(chart.locator(".retail-chart-readout")).toHaveClass(/is-choice/);
  // The readout follows the keyboard without changing the planner's own input.
  await chart.locator("svg").focus();
  await page.keyboard.press("End");
  await expect(chart.locator(".retail-chart-readout")).toContainText("52 työviikonloppua");
  await expect(frame.locator("#weekends")).toHaveValue("3");
  const box = await chart.locator("svg").boundingBox();
  await page.mouse.click(box.x + 46 * box.width / Math.max(260, box.width) + 2, box.y + box.height / 2);
  await expect(chart.locator(".retail-chart-readout")).toContainText(/^0 työviikonloppua/);
  // Changing an input redraws the headline (the A limit crossing marker moves).
  await expect(chart.locator(".limit-label")).toContainText(["A raja"]);
  await frame.locator("#betaWeekendsA").fill("10");
  await expect(chart.locator(".retail-chart-readout")).toContainText("10 työviikonloppua");
  expect(await chart.locator("svg").evaluate(svg => svg.scrollWidth <= svg.parentElement.clientWidth + 1)).toBe(true);
});

test("detailed curves open from Laskuri into Analyysi > Ennuste", async ({page}) => {
  const frame = await openPlanner(page);
  await expect(frame.locator("#curves-title")).toBeHidden();
  await frame.getByRole("button", {name: "Avaa Ennuste"}).click();
  await expect(tab(page, "Ennuste")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#beta-topic-forecast")).toBeVisible();
  await expect(page.locator("#beta-topic-pay")).toBeHidden();
  for (const id of ["retailForecastGain", "retailForecastDiff", "retailForecastGross"]) {
    await expect(page.locator(`#${id} svg`)).toHaveCount(1);
  }
  await expect(page.locator("#retailForecastDiff .retail-chart-readout")).toContainText("A − B");
  await expect(page.locator("#retailForecastGainNote")).toContainText("työviikonloppu");
  // Charts fit a 360 px phone without horizontal scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  // The shared topics still switch back.
  await tab(page, "Palkat").click();
  await expect(page.locator("#beta-topic-forecast")).toBeHidden();
  await expect(page.locator("#beta-topic-pay")).toBeVisible();
  await expect(tab(page, "Ennuste")).toHaveAttribute("aria-pressed", "false");
});

test("Ennuste explains itself before the planner has a forecast", async ({page}) => {
  await page.setViewportSize({width: 360, height: 800});
  await page.route("**/experiments/year-planner/**", route => route.abort());
  await page.goto("/");
  await expect(page.locator("#dashboardYear option").first()).toBeAttached();
  await tab(page, "Analyysi").click();
  await tab(page, "Ennuste").click();
  await expect(page.locator("#retailForecastEmpty")).toBeVisible();
  await expect(page.locator("[data-forecast-card]").first()).toBeHidden();
});

test("C follows the planning year: 2026 table, 2027 preliminary, later years 2027", async ({page}) => {
  const frame = await openPlanner(page);
  await frame.locator("#baseGross").fill("40000");
  const readout = frame.locator("#retailHeadlineChart .retail-chart-readout");
  const chart = frame.locator("#retailHeadlineChart svg");
  const atZero = async () => { await chart.focus(); await page.keyboard.press("Home"); };
  // Veronmaksajat 2026: 40 000 € → 30 268 € net.
  await atZero();
  await expect(readout).toContainText("C · 2026-viite 30 268 €");
  // Veronmaksajat 20.11.2026 preliminary 2027: 23.8 % → 30 480 € net.
  await frame.locator("#planYear").fill("2027");
  await atZero();
  await expect(readout).toContainText("C · 2027-viite 30 480 €");
  await expect(frame.locator("#retailHeadlineSource")).toContainText("veroviite 2027 (ennakkoarvio).");
  await expect(frame.locator("#betaProgressSource")).toContainText("20.11.2026");
  await frame.locator("#planYear").fill("2029");
  await atZero();
  await expect(readout).toContainText("C · 2027-viite 30 480 €");
});

test("Laskuri keeps numbered steps, KTA, comparison and progress visible", async ({page}) => {
  const frame = await openPlanner(page);
  const order = await frame.locator(".shell").evaluate(shell => [...shell.children]
    .filter(node => node.getBoundingClientRect().height > 0)
    .map(node => node.id || node.querySelector("h2")?.id || node.className));
  expect(order.slice(0, 10)).toEqual([
    "retailSteps", "retailHeadlineTitle", "betaAnnualABSummary", "retail-step-label",
    "history-title", "income-title", "weekends-title", "tax-title", "betaCGoalSection", "retailMore"
  ]);
  const headings = await frame.locator(".shell > section > h2, .shell > section > .subtitle > h2, .shell > section > .retail-planner-intro h2")
    .evaluateAll(nodes => nodes.filter(node => node.getBoundingClientRect().height).map(node => node.textContent.trim()));
  expect(headings.filter(text => /^\d\./.test(text))).toEqual([
    "1. Vuosi ja palkkahistoria", "2. Ansiot ja viikonlopun brutto", "3. Työviikonloput A ja B",
    "4. Verokortit A ja B", "5. Nettotavoite C (valinnainen)"
  ]);
  await expect(frame.locator(".shell details")).toHaveCount(0);
  for (const id of ["rulesConfirmed","hourlyRate","ktaRate","betaWeekendsA","betaWeekendsB",
    "rateConfirmedA","rateConfirmedB","betaCTarget","rateUncertainty","allComparisonsToggle"]) {
    await expect(frame.locator("#" + id)).toBeVisible();
  }
  await expect(frame.locator("#allComparisonsToggle")).toHaveAttribute("aria-expanded", "false");
  await expect(frame.locator("#betaProgressChart svg")).toBeVisible();
});

test("paycheck table shows 2 week and monthly net and judges the hourly floor", async ({page}) => {
  const frame = await openPlanner(page);
  await frame.locator("#rateA").fill("20");
  await frame.locator("#extraA").fill("50");
  await frame.locator("#otherDeductions").fill("10");
  const box = frame.locator("#retailPaycheck");
  // 35 000 € / 26 and / 12 at 70 % take-home.
  await expect(box.getByRole("row", {name: /Perustili \/ 2 vk/})).toContainText("942 €");
  await expect(box.getByRole("row", {name: /Perustili \/ kk/})).toContainText("2\u00a0042 €");
  await frame.locator("#retailMinHour").fill("30");
  await expect(frame.locator("#retailMinHourVerdict")).toContainText("A: ylittää rajasi vain tulorajaan asti");
  await frame.locator("#limitA").fill("30000");
  await expect(frame.locator("#retailBaseOver")).toContainText("ylittää tulorajan (A");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({width, height: 800});
    expect(await box.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test("empty Laskuri shows a hint instead of a flat 0 € chart and table", async ({page}) => {
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00+02:00"));
  await page.setViewportSize({width: 360, height: 800});
  await page.goto("/");
  await expect(page.locator("#dashboardYear option").first()).toBeAttached();
  await tab(page, "Laskuri").click();
  const frame = page.frameLocator("#plannerFrame");
  await expect(frame.locator("#retailHeadlineChart")).toContainText("Kuvaaja piirtyy, kun");
  await expect(frame.locator("#retailSteps .retail-answer")).toBeHidden();
  await expect(frame.locator("#betaABDifference")).toBeHidden();
  await expect(frame.locator("#retailHeadlineChart svg")).toHaveCount(0);
  await expect(frame.locator("#retailPaycheck")).toBeHidden();
  await frame.locator("#baseGross").fill("35000");
  await expect(frame.locator("#retailHeadlineChart svg")).toHaveCount(1);
  await expect(frame.locator("#retailPaycheck")).toBeVisible();
  // Axis labels never read "−0" or repeat a rounded value.
  const ticks = await frame.locator("#retailHeadlineChart svg > text").allTextContents();
  expect(ticks.some(text => /^[−-]0$/.test(text))).toBe(false);
});

test("Ennuste marks the 2027 C reference as preliminary", async ({page}) => {
  const frame = await openPlanner(page);
  await frame.locator("#planYear").fill("2027");
  await frame.getByRole("button", {name: "Avaa Ennuste"}).click();
  const legend = page.locator("#retailForecastGain .retail-chart-legend");
  await expect(legend).toContainText("C · 2027-viite (ennakkoarvio)");
});

test("rate sensitivity choice stays reachable under Tarkemmat tulokset", async ({page}) => {
  const frame = await openPlanner(page);
  const select = frame.locator("#rateUncertainty");
  await expect(frame.locator("#retailMore #rateUncertainty")).toHaveCount(1);
  await expect(select).toBeVisible();
  const summary = frame.locator("#sensitivitySummary");
  const before = await summary.textContent();
  await select.selectOption("2");
  await expect(summary).not.toHaveText(before);
});

test("charts redrawn after an input change still follow a narrower screen", async ({page}) => {
  const frame = await openPlanner(page);
  await page.setViewportSize({width: 800, height: 800});
  const chart = frame.locator("#retailHeadlineChart svg");
  await frame.locator("#betaWeekendsA").fill("5");
  await expect(frame.locator("#retailHeadlineChart .retail-chart-readout")).toContainText("5 työviikonloppua");
  const wide = Number(await chart.getAttribute("width"));
  await page.setViewportSize({width: 360, height: 800});
  await expect.poll(async () =>
    Number(await chart.getAttribute("width"))).toBeLessThan(wide);
});

test("visible steps lead through KTA, independent weekends and OmaVero without losing focus or values", async ({page}) => {
  const frame = await openPlanner(page);
  const guide = frame.locator("#retailSteps");
  const answer = guide.locator(".retail-answer");
  const step = id => guide.locator(`[aria-controls="${id}"]`);
  const jump = async id => {
    await step(id).click();
    await expect(frame.locator("#" + id)).toBeFocused();
    await expect(frame.locator("#" + id)).toBeInViewport({ratio: 1});
  };
  await expect(answer).toContainText(await frame.locator("#betaABYearA").innerText());
  await expect(step("tax-title")).toContainText("Tarkista A ja B");
  await jump("income-title");
  await frame.getByRole("radio", {name: "Tunnit ja KTA"}).check();
  await expect(answer).toBeHidden();
  await expect(frame.locator("#retailHeadlineChart")).toContainText("Vahvista ensin");
  await expect(frame.locator("#weekendBreakdown")).toBeHidden();
  await expect(step("income-title")).toContainText("Täytä tuntipalkka ja KTA");
  await frame.locator("#hourlyRate").fill("24.51");
  await frame.locator("#ktaRate").fill("25.07");
  await expect(frame.locator("#weekendPayDetails .retail-check")).toContainText("Vahvista korvaussäännöt");
  await frame.locator("#rulesConfirmed").check();
  await expect(step("income-title")).toContainText("KTA käytössä");
  await expect(answer).toBeVisible();
  await frame.getByRole("radio", {name: "16 h summa"}).check();
  await expect(frame.locator("#weekendGross")).toHaveValue("1000");
  await frame.getByRole("button", {name: "Viikonloput →"}).click();
  await expect(frame.locator("#weekends-title")).toBeFocused();
  await frame.locator("#betaWeekendsB").fill("7");
  await expect(step("weekends-title")).toContainText("A 3 · B 7");
  await expect(answer).toContainText(await frame.locator("#betaABYearB").innerText());
  await jump("tax-title");
  await frame.locator("#rateConfirmedA").check();
  await expect(step("tax-title")).toContainText("Tarkista B");
  await frame.locator("#rateConfirmedB").check();
  await expect(step("tax-title")).toContainText("Tarkistettu OmaVerosta");
  await frame.locator("#rateA").fill("21");
  await expect(step("tax-title")).toContainText("Tarkista A");
  await frame.locator('[aria-labelledby="tax-title"] button[aria-controls="retailSteps"]').click();
  await expect(answer).toBeInViewport({ratio:1});
  await jump("betaProgressTitle");
  await jump("betaCGoalHeading");
  await frame.locator("#betaCTarget").fill("2400");
  await expect(step("betaCGoalHeading")).toContainText("2400 €/kk");
  await step("history-title").focus();
  await page.keyboard.press("Enter");
  await expect(frame.locator("#history-title")).toBeFocused();
  await frame.locator("#planYear").fill("202");
  await expect(answer).toBeHidden();
  await expect(frame.locator("#retailHeadlineChart svg")).toHaveCount(0);
  await frame.locator("#planYear").fill("2027");
  await expect(step("tax-title")).toContainText("Tarkista A ja B");
  await expect(answer).toBeVisible();
});


test("a missing weekend amount for B is explained where the user sets the count", async ({page}) => {
  const frame = await openPlanner(page);
  await frame.locator("#betaWeekendsA").fill("0");
  await frame.locator("#weekendGross").fill("0");
  await frame.locator("#betaWeekendsB").fill("6");
  await expect(frame.locator(".retail-counts ~ .retail-check")).toContainText("Anna vaiheessa 2");
  await expect(frame.locator(".retail-answer")).toBeHidden();
  await frame.locator("#weekendGross").fill("900");
  await expect(frame.locator(".retail-counts ~ .retail-check")).toBeHidden();
  await expect(frame.locator(".retail-answer")).toBeVisible();
  await expect(frame.locator("#betaWeekendsB")).toHaveValue("6");
});
