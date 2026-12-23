/* Thought → Speak — shadow.js: the Shadowing scenario. You paste the lines of a clip you're copying (a news
   presenter, a YouTube talk), play the clip, and speak along; the coach compares you with those lines. */
import { $, esc, state } from "./core.js";

export const SHADOW = "Shadowing";
const KEY = "tts-shadow";
const MAX = 3000;

let saved = { passage: "", source: "", link: "", clip: "" };
function load() {
  try { saved = { ...saved, ...(JSON.parse(localStorage.getItem(KEY) || "{}")) }; } catch (_) {}
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) {}
}

/** "1:25", "85", "1m 25s" → seconds (null if empty or nonsense). */
export function parseClip(v) {
  const s = String(v || "").trim().toLowerCase();
  if (!s) return null;
  let m = s.match(/^(\d{1,2}):([0-5]?\d)$/);
  if (m) return +m[1] * 60 + +m[2] || null;
  m = s.match(/^(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/);
  if (m && (m[1] || m[2])) return (+(m[1] || 0)) * 60 + +(m[2] || 0) || null;
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(+s) || null : null;
}

/** Only plain https links can be opened from here. */
export function safeLink(v) {
  try {
    const u = new URL(String(v || "").trim());
    return u.protocol === "https:" ? u.href : null;
  } catch (_) { return null; }
}

export const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;

/** Extra fields a shadowing take sends with its transcript. */
export function shadowBody() {
  return { kind: "shadow", target_text: saved.passage.trim().slice(0, MAX),
           source: saved.source.trim().slice(0, 200) || null, clip_seconds: parseClip(saved.clip) };
}
export const shadowReady = () => words(saved.passage) >= 3;

function render() {
  const box = $("shBox");
  box.innerHTML = `
    <label class="small" for="shPassage"><b>Lines you're shadowing</b></label>
    <textarea id="shPassage" rows="5" maxlength="${MAX}"
      placeholder="Paste the words of the part you're copying. On YouTube: ⋯ under the video → Show transcript → copy 30–60 seconds."></textarea>
    <div class="sh-row">
      <input id="shSource" maxlength="200" placeholder="Speaker or channel (optional), e.g. a news presenter">
      <input id="shClip" maxlength="12" placeholder="Clip length, e.g. 0:45" title="How long the part you pasted lasts in the video — lets the coach compare your pace with the speaker's">
    </div>
    <div class="sh-row">
      <input id="shLink" maxlength="500" inputmode="url" placeholder="Video link (optional, stays on this device)">
      <a id="shOpen" class="ghost sm btn-link hidden" target="_blank" rel="noopener noreferrer">▶ Open clip</a>
    </div>
    <p class="small muted" id="shHint"></p>
    <p class="small muted">🎧 Wear headphones, so the mic hears only you. Play the clip and speak along, half a word behind the speaker.
      No clip yet? Tap “↻ Sample passage” and read it like a news presenter.</p>`;
  const p = $("shPassage"), src = $("shSource"), clip = $("shClip"), link = $("shLink");
  p.value = saved.passage; src.value = saved.source; clip.value = saved.clip; link.value = saved.link;
  const sync = () => {
    saved = { passage: p.value, source: src.value, clip: clip.value, link: link.value };
    save();
    state.prompt = saved.passage.trim() || state.prompt;
    const href = safeLink(saved.link);
    $("shOpen").classList.toggle("hidden", !href);
    if (href) $("shOpen").href = href;
    const n = words(saved.passage), secs = parseClip(saved.clip);
    $("shHint").textContent = !n ? "" : `${n} words` + (secs ? ` · speaker's pace about ${Math.round(n / (secs / 60))} words a minute` :
      " · add the clip length to compare your pace with the speaker's");
  };
  [p, src, clip, link].forEach((el) => (el.oninput = sync));
  sync();
}

/** "↻ Sample passage": one of the practice passages, for when there's no clip. */
export function useSample(text) {
  saved = { passage: text, source: "", clip: "", link: "" };
  save();
  render();
}

function onMode(mode) {
  const on = mode === SHADOW, box = $("shBox");
  if (!box) return;
  box.classList.toggle("hidden", !on);
  document.body.classList.toggle("shadowing", on);
  $("newPromptBtn").textContent = on ? "↻ Sample passage" : "↻ New prompt";
  if (!on) return;
  $("promptLabel").textContent = "Shadowing";
  $("customPromptBtn").classList.add("hidden");
  if (!saved.passage.trim() && state.prompt) saved.passage = state.prompt;   // first time: start from a sample
  render();
}

export function initShadow() {
  load();
  document.addEventListener("tts:mode", (e) => onMode(e.detail));
  if (state.mode === SHADOW) onMode(SHADOW);     // the page opened (or came back) on Shadowing
}
