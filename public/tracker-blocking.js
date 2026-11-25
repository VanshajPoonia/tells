// Shared by the probe frame, the page collector, the Worker's scoring and the checks table.
// Tracker blocking is reported, never scored: privacy settings are not a bot signal.

export const PROBE_MESSAGE_TYPE = "tells:third-party-cookie";
export const PROBE_PATH = "/probe/third-party-cookie/";
export const THIRD_PARTY_COOKIE_STATUSES = Object.freeze(["allowed", "partitioned", "blocked", "not_measured", "failed"]);

// Third-party cookies can only be tested from a frame on another site. Production has no probe
// site yet, so there the test reads not_measured. Local runs pair 127.0.0.1 with localhost.
export const PROBE_ORIGINS = Object.freeze({});

export function probeOriginFor(pageUrl) {
  let url;
  try {
    url = new URL(pageUrl);
  } catch (_) {
    return null;
  }
  const local = { "127.0.0.1": "localhost", localhost: "127.0.0.1" }[url.hostname];
  if (local) return `${url.protocol}//${local}${url.port ? `:${url.port}` : ""}`;
  return PROBE_ORIGINS[url.origin] || null;
}

// A cookie the frame kept, while the frame reports no access to its own cookies, is a per-site copy.
export function classifyThirdPartyCookies(kept, storageAccess) {
  if (!kept) return "blocked";
  return storageAccess === false ? "partitioned" : "allowed";
}

export function thirdPartyCookieStatus(trackerBlocking) {
  const status = trackerBlocking?.thirdPartyCookies?.status;
  return THIRD_PARTY_COOKIE_STATUSES.includes(status) ? status : "not_measured";
}

// navigator.doNotTrack is "1", "0", "unspecified" or null; older Firefox said "yes" and "no".
export function doNotTrackState(pageValue, headerValue) {
  const page = pageValue == null ? null : String(pageValue);
  const header = headerValue == null ? null : String(headerValue).trim();
  return { on: page === "1" || page === "yes" || header === "1", page, header };
}
