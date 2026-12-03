import { expect, test } from "@playwright/test";
import { stubSharedCards } from "./support/cards.js";

// The page runs on 127.0.0.1 and frames the probe from localhost, which the browser treats as another site.
test.beforeEach(async ({ page }) => stubSharedCards(page));

async function firstReport(page) {
  const response = page.waitForResponse((res) => res.request().method() === "POST" && res.url().endsWith("/api/report"));
  await page.goto("/");
  return (await response).json();
}

const reasonIds = (body) => body.verdict.reasons.map((reason) => reason.id);

test("a browser that allows third-party cookies says so and scores nothing", async ({ page }) => {
  const body = await firstReport(page);

  expect(body.client.trackerBlocking.thirdPartyCookies).toEqual({ status: "allowed", storageAccess: true });
  expect(reasonIds(body)).not.toContain("third_party_cookies_blocked");
  await expect(page.getByText("Third-party cookies allowed, Do Not Track off")).toHaveCount(1);
});

test("the DNT header is reported at 0 points", async ({ page }) => {
  await page.setExtraHTTPHeaders({ DNT: "1" });
  const body = await firstReport(page);

  expect(body.verdict.reasons.find((reason) => reason.id === "do_not_track_on")).toMatchObject({ points: 0, severity: "low", data: { header: "1" } });
  await expect(page.getByText("Third-party cookies allowed, Do Not Track on")).toHaveCount(1);
});

test("the probe frame leaves no cookie behind", async ({ page, context }) => {
  await firstReport(page);
  expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain("tells_third_party_probe");
});
