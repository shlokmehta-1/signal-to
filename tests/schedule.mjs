import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { info } from "../src/engine.mjs";

const first = info.dates[0],
  last = info.dates.at(-1);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({ timezoneId: "Asia/Tokyo" });
  for (const [day, offset, message] of [
    [first, -1, "starts on"],
    [first, 0, ""],
    [last, 0, ""],
    [last, 1, "expired"],
  ]) {
    const date = new Date(day + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() + offset);
    await page.clock.setFixedTime(date);
    await page.goto("http://127.0.0.1:4173");
    await page.getByText("Navigator", { exact: true }).click();
    const warning = page.locator("#schedule-warning");
    assert.equal(await page.locator('select[name="d"]').inputValue(), day);
    assert.equal(await warning.isVisible(), Boolean(message));
    if (message) assert.ok((await warning.innerText()).includes(message));
  }
} finally {
  await browser.close();
}
