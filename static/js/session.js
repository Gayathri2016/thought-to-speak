/* Thought → Speak — session.js: remember where you were — the section, the scenario and prompt, a lesson you're
   practising, your answer so far and your last feedback — so a refresh, or a phone reloading the page after you
   switch apps, brings you straight back. Kept in this browser only, per account, for a day; signing out clears it. */
import { $, state } from "./core.js";

const PREFIX = "tts-session:";
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const key = () => PREFIX + (state.userId || "local");
let forgotten = false;                               // after sign-out, nothing is saved again on the way out

/** What to remember right now. Pure apart from reading the page. */
export function snapshot() {
  const tab = document.querySelector(".tab.active")?.dataset.tab || "practice";
  const lessonOpen = !$("lessonView")?.classList.contains("hidden");
  return {
    v: 1, savedAt: Date.now(), tab,
    mode: state.mode, prompt: state.prompt, ctx: state.ctx || null,
    challenge: !!$("challenge")?.checked,
    transcript: $("transcript")?.value || "",
    lastJobId: state.lastJobId || null,
    lessonId: lessonOpen ? state.lesson?.id || null : null,
  };
}

export function saveSession() {
  if (!state.mode || forgotten) return;              // not started yet, or signing out
  try { localStorage.setItem(key(), JSON.stringify(snapshot())); } catch (_) {}
}

/** The saved session if it is this account's and still fresh, else null. */
export function loadSession(now = Date.now()) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(key()) || "null"); } catch (_) { return null; }
  return isUsable(s, now) ? s : null;
}

export function isUsable(s, now = Date.now()) {
  return !!(s && s.v === 1 && typeof s.mode === "string" && typeof s.prompt === "string"
    && now - (s.savedAt || 0) < MAX_AGE_MS);
}

/** Forget every remembered session on this device (sign out, delete account). */
export function clearSessions() {
  forgotten = true;
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch (_) {}
}

let timer = null;
/** Save a moment after things stop changing, and right away when the page is hidden or closed. */
export function watchSession() {
  const soon = () => { clearTimeout(timer); timer = setTimeout(saveSession, 500); };
  $("transcript")?.addEventListener("input", soon);
  ["tts:mode", "tts:take-done", "tts:tab"].forEach((ev) => document.addEventListener(ev, soon));
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveSession(); });
  window.addEventListener("pagehide", saveSession);
  setInterval(saveSession, 10000);                   // live speech fills the box without "input" events
}
