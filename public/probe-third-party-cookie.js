// Runs inside a frame from another site. It writes one fixed test cookie, reads it back, deletes it
// and tells the parent page whether the frame could keep it. Nothing else is read or sent.
import { PROBE_MESSAGE_TYPE, classifyThirdPartyCookies } from "./tracker-blocking.js";

const NAME = "tells_third_party_probe";

async function probe() {
  let kept = false;
  try {
    document.cookie = `${NAME}=1; Max-Age=60; Path=/; SameSite=None; Secure`;
    kept = document.cookie.split("; ").includes(`${NAME}=1`);
    document.cookie = `${NAME}=; Max-Age=0; Path=/; SameSite=None; Secure`;
  } catch (_) {
    kept = false;
  }
  let storageAccess = null;
  try {
    if (typeof document.hasStorageAccess === "function") storageAccess = await document.hasStorageAccess();
  } catch (_) {
    storageAccess = null;
  }
  return { kept, storageAccess, status: classifyThirdPartyCookies(kept, storageAccess) };
}

if (window.parent !== window) {
  probe().then((result) => window.parent.postMessage({ type: PROBE_MESSAGE_TYPE, ...result }, "*"));
}
