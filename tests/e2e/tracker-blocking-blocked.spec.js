import { chromium, expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stubSharedCards } from "./support/cards.js";

// Chrome's "Block third-party cookies" setting is a profile preference, so this test launches its own profile.
// The headless shell ignores profile preferences, so it runs full Chromium in new headless mode.
test("with third-party cookies blocked the frame cannot keep its cookie, and the row still passes", async ({ browserName, baseURL }, testInfo) => {
  test.skip(browserName !== "chromium", "cookie_controls_mode is a Chrome preference");
  const profile = testInfo.outputPath("profile");
  mkdirSync(join(profile, "Default"), { recursive: true });
  writeFileSync(join(profile, "Default", "Preferences"), JSON.stringify({ profile: { cookie_controls_mode: 1 } }));
  const context = await chromium.launchPersistentContext(profile, {
    baseURL,
    channel: "chromium",
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {})
  });

  try {
    const page = await context.newPage();
    await stubSharedCards(page);
    const response = page.waitForResponse((res) => res.request().method() === "POST" && res.url().endsWith("/api/report"));
    await page.goto("/");
    const body = await (await response).json();

    expect(body.client.trackerBlocking.thirdPartyCookies).toEqual({ status: "blocked", storageAccess: false });
    expect(body.verdict.reasons.find((reason) => reason.id === "third_party_cookies_blocked")).toMatchObject({ points: 0, severity: "low" });
    await expect(page.getByText("Third-party cookies blocked, Do Not Track off")).toHaveCount(1);
  } finally {
    await context.close();
  }
});
