import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage();
  await p.setViewportSize({ width: 1360, height: 960 });
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:4173", { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".pin", { state: "attached" });
  await p.waitForTimeout(1200);
  console.log(
    "Map tiles:",
    await p.locator(".leaflet-tile-loaded").count(),
    await p.innerText("#status"),
  );
  await p.screenshot({ path: "screenshots/desktop.png" });
  const star = p.locator(".star").nth(1);
  const name = await star.getAttribute("aria-label");
  await star.click();
  await p.click("#theme");
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForSelector(".star");
  assert.equal(
    await p.locator(".star").first().getAttribute("aria-label"),
    name,
  );
  assert.equal(
    await p.locator(".star").first().getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await p.locator("#theme").getAttribute("aria-pressed"), "true");
  await p.fill("input", "5");
  await p.locator(".fleet button").first().click();
  await p.waitForSelector(".selected");
  await p.getByText("Navigator", { exact: true }).click();
  await p.waitForSelector(".leg");
  await p.click(".swap");
  await p.waitForFunction(() =>
    document.querySelector(".leg")?.innerText.includes("Kipling"),
  );
  await p.getByText("Insights", { exact: true }).click();
  await p.waitForSelector(".rank");
  await p.selectOption("[name=line]", "2");
  await p.selectOption("[name=month]", { index: 1 });
  await p.waitForTimeout(350);
  await p.locator(".bar").first().click();
  await p.getByText("Predict", { exact: true }).click();
  await p.waitForSelector("#extra");
  await p.selectOption("[name=line]", "4");
  await p.waitForFunction(() =>
    document.querySelector("#summary").innerText.includes("All hours"),
  );
  await p.setViewportSize({ width: 390, height: 844 });
  for (const tab of ["Predict", "Insights", "Navigator", "Live"]) {
    await p.getByText(tab, { exact: true }).click();
    await p.waitForTimeout(400);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      tab,
    );
  }
  await p.route("**/api/live*", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await p.getByText("Live", { exact: true }).click();
  await p.waitForSelector("#error");
  await p.click("#error button");
  await p.waitForSelector(".star");
  assert.equal(await p.isVisible("#error"), false);
  assert.deepEqual(errors, []);
  console.log("Browser checks passed");
} finally {
  await browser.close();
}
