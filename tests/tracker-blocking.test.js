import { describe, expect, it } from "vitest";
import { buildCheckRows } from "../public/checks-view-model.js";
import { classifyThirdPartyCookies, doNotTrackState, probeOriginFor, thirdPartyCookieStatus } from "../public/tracker-blocking.js";
import { scoreReport } from "../src/report-verdict.js";
import { knownGoodBrowserReports } from "./e2e/fixtures/known-good-browsers.js";

const good = knownGoodBrowserReports[0];

function client({ cookies, doNotTrack = null, globalPrivacyControl } = {}) {
  return {
    ...good.client,
    browser: { ...good.client.browser, doNotTrack, ...(globalPrivacyControl === undefined ? {} : { globalPrivacyControl }) },
    ...(cookies ? { trackerBlocking: { thirdPartyCookies: cookies } } : {})
  };
}

function scored(clientData, headers = good.headers) {
  return scoreReport({ server: { userAgent: headers["user-agent"], headers }, client: clientData });
}

function trackerRow(clientData, headers = good.headers) {
  const verdict = scored(clientData, headers);
  return buildCheckRows({ server: { userAgent: headers["user-agent"], headers }, client: clientData, verdict }).find((row) => row.name === "Tracker blocking");
}

describe("probe origin", () => {
  it("pairs 127.0.0.1 with localhost, keeping the protocol and port", () => {
    expect(probeOriginFor("http://127.0.0.1:8788/")).toBe("http://localhost:8788");
    expect(probeOriginFor("http://localhost:8787/checks/")).toBe("http://127.0.0.1:8787");
  });

  it("has no probe site for production yet, or for a URL it cannot read", () => {
    expect(probeOriginFor("https://tells.blowhorn.ai/")).toBeNull();
    expect(probeOriginFor("not a url")).toBeNull();
  });
});

describe("third-party cookie outcome", () => {
  it("reads a cookie the frame could not keep as blocked", () => {
    expect(classifyThirdPartyCookies(false, true)).toBe("blocked");
    expect(classifyThirdPartyCookies(false, null)).toBe("blocked");
  });

  it("reads a kept cookie without storage access as kept per site", () => {
    expect(classifyThirdPartyCookies(true, false)).toBe("partitioned");
  });

  it("reads a kept cookie with storage access, or no answer, as allowed", () => {
    expect(classifyThirdPartyCookies(true, true)).toBe("allowed");
    expect(classifyThirdPartyCookies(true, null)).toBe("allowed");
  });

  it("treats a missing or unknown status as not measured", () => {
    expect(thirdPartyCookieStatus(undefined)).toBe("not_measured");
    expect(thirdPartyCookieStatus({ thirdPartyCookies: { status: "eaten" } })).toBe("not_measured");
    expect(thirdPartyCookieStatus({ thirdPartyCookies: { status: "blocked" } })).toBe("blocked");
  });
});

describe("Do Not Track", () => {
  it("is on when the page or the header says 1", () => {
    expect(doNotTrackState("1", null)).toEqual({ on: true, page: "1", header: null });
    expect(doNotTrackState(null, " 1 ")).toEqual({ on: true, page: null, header: "1" });
    expect(doNotTrackState("yes", undefined).on).toBe(true);
  });

  it("is off for 0, unspecified and no value", () => {
    for (const value of ["0", "unspecified", "no", null]) expect(doNotTrackState(value, null).on, String(value)).toBe(false);
    expect(doNotTrackState(null, "0").on).toBe(false);
  });
});

describe("tracker blocking scoring", () => {
  const baseline = scored(client({ cookies: { status: "allowed", storageAccess: true } }));

  it("reports blocked third-party cookies at 0 points without changing the score", () => {
    const verdict = scored(client({ cookies: { status: "blocked", storageAccess: false } }));
    expect(verdict.reasons.find((reason) => reason.id === "third_party_cookies_blocked")).toMatchObject({ points: 0, severity: "low", data: { status: "blocked", storageAccess: false } });
    expect(verdict.score).toBe(baseline.score);
    expect(verdict.classification).toBe(baseline.classification);
  });

  it("reports nothing for allowed, kept per site or unmeasured cookies", () => {
    for (const status of ["allowed", "partitioned", "not_measured", "failed"]) {
      const verdict = scored(client({ cookies: { status } }));
      expect(verdict.reasons.map((reason) => reason.id), status).not.toContain("third_party_cookies_blocked");
    }
  });

  it("reports Do Not Track from the page or the DNT header at 0 points", () => {
    const fromPage = scored(client({ doNotTrack: "1" }));
    expect(fromPage.reasons.find((reason) => reason.id === "do_not_track_on")).toMatchObject({ points: 0, severity: "low", data: { page: "1", header: null } });
    const fromHeader = scored(client(), { ...good.headers, dnt: "1" });
    expect(fromHeader.reasons.find((reason) => reason.id === "do_not_track_on")).toMatchObject({ data: { page: null, header: "1" } });
    expect(fromHeader.score).toBe(baseline.score);
  });

  it("scores nothing about tracker blocking on a server-only check", () => {
    const verdict = scoreReport({ server: { userAgent: good.headers["user-agent"], headers: { ...good.headers, dnt: "1" } }, client: null });
    expect(verdict.reasons.map((reason) => reason.id)).not.toContain("do_not_track_on");
  });
});

describe("Tracker blocking row", () => {
  it("passes and names blocked cookies and Do Not Track", () => {
    const row = trackerRow(client({ cookies: { status: "blocked", storageAccess: false }, doNotTrack: "1", globalPrivacyControl: true }));
    expect(row).toMatchObject({ status: "pass", summary: "Third-party cookies blocked, Do Not Track on", slug: "tracker-blocking", group: "fingerprint" });
    expect(row.result).toContain("third-party cookies blocked");
    expect(row.result).toContain("GPC on");
  });

  it("says kept per site, allowed or not measured", () => {
    expect(trackerRow(client({ cookies: { status: "partitioned", storageAccess: false } })).summary).toBe("Third-party cookies kept per site, Do Not Track off");
    expect(trackerRow(client({ cookies: { status: "allowed", storageAccess: true } })).summary).toBe("Third-party cookies allowed, Do Not Track off");
    expect(trackerRow(client({ cookies: { status: "not_measured" } })).summary).toBe("Third-party cookies not measured, Do Not Track off");
    expect(trackerRow(client()).summary).toBe("Third-party cookies not measured, Do Not Track off");
  });

  it("is not available without a browser report", () => {
    const rows = buildCheckRows({ server: { userAgent: good.headers["user-agent"], headers: good.headers }, client: null, verdict: { reasons: [] } });
    expect(rows.find((row) => row.name === "Tracker blocking")).toMatchObject({ status: "na" });
  });
});
