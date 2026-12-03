import { test, expect } from "@playwright/test";

test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true});

const tab = (page, name) => page.getByRole("button", {name, exact:true});

async function current(page, view, name) {
  await expect(page.locator("#activeView")).toHaveAttribute("data-view", view);
  await expect(tab(page, name)).toHaveAttribute("aria-current", "page");
}

test("first-level tab follows Back, Forward and offline reload without modifying the URL", async ({page, context}) => {
  await page.goto("/");
  const url = page.url();
  await current(page, "tracking", "Seuranta");
  await tab(page, "Historia").click();
  await current(page, "history", "Historia");
  await tab(page, "Asetukset").click();
  await current(page, "data", "Asetukset");
  const entries = await page.evaluate(() => history.length);
  await tab(page, "Asetukset").click();
  await page.goBack();
  await current(page, "history", "Historia");
  await page.goBack();
  await current(page, "tracking", "Seuranta");
  await page.goForward();
  await current(page, "history", "Historia");
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await current(page, "history", "Historia");
  await page.goForward();
  await current(page, "data", "Asetukset");
  expect(await page.evaluate(() => history.length)).toBe(entries);
  await expect(page).toHaveURL(url);
});

test("Back defers a tab change until the open PDF workspace is dismissed", async ({page}) => {
  await page.goto("/");
  await tab(page, "Analyysi").click();
  await current(page, "analysis", "Analyysi");
  await tab(page, "Seuranta").click();
  await current(page, "tracking", "Seuranta");
  await page.locator("#betaImportOpen").click();
  const workspace = page.getByRole("dialog", {name:"Palkkalaskelmien tuonti"});
  await expect(workspace).toBeVisible();

  await page.goBack();
  await expect(workspace).toBeVisible();
  await current(page, "tracking", "Seuranta");
  await workspace.getByRole("button", {name:"← Seurantaan",exact:true}).click();
  await expect(workspace).toBeHidden();
  await current(page, "analysis", "Analyysi");
  await expect(tab(page, "Analyysi")).toBeFocused({timeout:3000});
});


test("closing the PDF workspace without a deferred tab returns focus to the opener", async ({page}) => {
  await page.goto("/");
  const opener = page.locator("#betaImportOpen");
  await opener.click();
  const workspace = page.getByRole("dialog", {name:"Palkkalaskelmien tuonti"});
  await expect(workspace).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(workspace).toBeHidden();
  await expect(opener).toBeFocused();
});
