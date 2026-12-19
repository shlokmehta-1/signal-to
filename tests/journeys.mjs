import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6000);
  const open = async () => {
    await page.goto("http://127.0.0.1:4173");
    await page.getByText("Navigator", { exact: true }).click();
    await page.waitForSelector("#save-journey");
  };
  await open();
  await page.click(".swap");
  await page.fill('input[name="time"]', "09:15");
  await page.click("#save-journey");
  await page.click("#save-journey");
  assert.equal(await page.locator("#saved-list > div").count(), 1);
  await open();
  const [day] = await page.selectOption('select[name="d"]', { index: 2 });
  const plan = page.waitForRequest(
    (r) =>
      r.url().includes("/api/plan?") &&
      new URL(r.url()).searchParams.get("from") === "Kipling",
  );
  await page.getByText("Kipling → Union · 09:15", { exact: true }).click();
  const params = new URL((await plan).url()).searchParams;
  assert.equal(params.get("d"), day);
  assert.equal(params.get("time"), "09:15");
  assert.equal(params.get("to"), "Union");
  await page.waitForSelector(".leg");
  await page.getByRole("button", { name: /^Remove Kipling/ }).click();
  await open();
  assert.equal(await page.locator("#saved-list > div").count(), 0);
} finally {
  await browser.close();
}
