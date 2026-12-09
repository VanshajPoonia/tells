import { PROBE_MESSAGE_TYPE, PROBE_PATH, THIRD_PARTY_COOKIE_STATUSES, probeOriginFor } from "./tracker-blocking.js";

// Only the probe's outcome is sent: a status and whether the frame had storage access.
export async function collectTrackerBlocking({ timeoutMs = 4000 } = {}) {
  const origin = probeOriginFor(location.href);
  if (!origin) return { thirdPartyCookies: { status: "not_measured" } };
  return { thirdPartyCookies: await probeThirdPartyCookies(origin, timeoutMs) };
}

function probeThirdPartyCookies(origin, timeoutMs) {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.tabIndex = -1;
    iframe.style.cssText = "position:absolute;width:1px;height:1px;left:-9999px;top:-9999px;border:0";

    const finish = (result) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      iframe.remove();
      resolve(result);
    };
    const onMessage = (event) => {
      if (event.origin !== origin || event.source !== iframe.contentWindow || event.data?.type !== PROBE_MESSAGE_TYPE) return;
      const { status, storageAccess } = event.data;
      if (!THIRD_PARTY_COOKIE_STATUSES.includes(status)) return finish({ status: "failed" });
      finish({ status, storageAccess: typeof storageAccess === "boolean" ? storageAccess : null });
    };
    const timer = setTimeout(() => finish({ status: "failed" }), timeoutMs);

    window.addEventListener("message", onMessage);
    iframe.src = `${origin}${PROBE_PATH}`;
    document.body.appendChild(iframe);
  });
}
