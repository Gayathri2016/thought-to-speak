/* Thought → Speak — inapp.js: spot the built-in browsers of social apps (where the microphone often doesn't work)
   and count anonymous funnel steps. Pure helpers are exported for tests; nothing here stores anything about you. */

const APPS = [
  [/LinkedInApp/i, "LinkedIn"],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, "Facebook"],
  [/Instagram/i, "Instagram"],
  [/musical_ly|BytedanceWebview|TikTok/i, "TikTok"],
  [/Snapchat/i, "Snapchat"],
  [/\bLine\//i, "LINE"],
  [/MicroMessenger/i, "WeChat"],
];

/** The social app whose built-in browser this is, or null. */
export function inAppBrowser(ua = (typeof navigator !== "undefined" ? navigator.userAgent : "")) {
  for (const [re, name] of APPS) if (re.test(ua || "")) return name;
  return null;
}

export const isAndroid = (ua = (typeof navigator !== "undefined" ? navigator.userAgent : "")) => /Android/i.test(ua || "");

/** An Android link that opens this page in Chrome instead of the app's built-in browser. */
export function chromeIntent(loc) {
  return `intent://${loc.host}${loc.pathname}${loc.search}#Intent;scheme=https;package=com.android.chrome;end`;
}

/** Anonymous daily counts: the event name only, sent without waiting. */
export function track(event) {
  try {
    const body = new Blob([JSON.stringify({ event })], { type: "application/json" });
    if (navigator.sendBeacon && navigator.sendBeacon("/api/events", body)) return;
    fetch("/api/events", { method: "POST", body, keepalive: true, credentials: "same-origin",
      headers: { "Content-Type": "application/json" } }).catch(() => {});
  } catch (_) { /* counting must never get in the way */ }
}

/** Show the "open in your browser" banner when inside a social app. Returns the app name, or null. */
export function showInAppBanner(el = document.getElementById("inappBanner")) {
  const app = inAppBrowser();
  if (!app || !el) return app;
  const android = isAndroid();
  el.innerHTML = `
    <b>You're in the ${app} app's browser — the microphone may not work here.</b>
    <span>${android ? "Open the site in Chrome to record your voice."
      : `Tap <b>⋯</b> (or the share icon) and choose <b>Open in Safari</b> to record your voice.`}
      You can also type your answer here.</span>
    <span class="inapp-actions">
      ${android ? `<a class="primary sm" id="inappOpen" href="${chromeIntent(location)}">Open in Chrome</a>` : ""}
      <button class="ghost sm" id="inappCopy" type="button">Copy link</button>
    </span>`;
  el.classList.remove("hidden");
  const copy = document.getElementById("inappCopy");
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(location.origin + "/"); copy.textContent = "Link copied ✓"; }
    catch (_) { copy.textContent = location.host; }       // no clipboard in some app browsers: show it to copy by hand
  };
  return app;
}

/** Count this page view once per browser tab (a guest start reloads the page; that isn't a new visit). */
export function countLanding(app) {
  try {
    if (sessionStorage.getItem("tts-landed")) return;
    sessionStorage.setItem("tts-landed", "1");
  } catch (_) { /* private mode: count anyway */ }
  track("landing");
  if (app) track("landing_inapp");
}
