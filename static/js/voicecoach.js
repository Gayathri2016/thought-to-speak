/* Thought → Speak — voicecoach.js: the feedback, spoken. A short voice summary (score → what worked → the one fix
   → how to say it) in the browser's own voice: free, private (no audio leaves the device), no reading required.
   coachScript() is pure, for tests; the player only touches the page when it plays. */

const VIEW_KEY = "tts-feedback-view";   // "listen" (default) or "read"

/** Plain spoken English from UI text: no emoji, symbols read naturally, ranges said as words. */
export function speakable(s) {
  return String(s || "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/(\d+)\s*[–-]\s*(\d+)/g, "$1 to $2")
    .replace(/\s*[–—]\s*/g, ", ")
    .replace(/\s*→\s*/g, " becomes ")
    .replace(/[“”"]/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const short = (s, n = 16) => {                         // quotes are read as a reminder, not in full
  const w = speakable(s).split(" ");
  return w.length > n ? w.slice(0, n).join(" ") + "…" : w.join(" ");
};
const sentence = (s) => { const t = speakable(s); return t && !/[.!?…]$/.test(t) ? t + "." : t; };

/** The spoken feedback, as separate segments (each one highlights its card while it plays). */
export function coachScript(a, headline = "") {
  if (!a) return [];
  const out = [];
  const score = a.overall_score;
  out.push({ key: "score", text: `You scored ${score} out of 100. ${sentence(headline)}`.trim() });
  const f = a.focus;
  if (f) {
    const s = f.strength || {};
    out.push({ key: "good", text: `What worked: ${s.quote ? `when you said, ${short(s.quote)}, ` : ""}${sentence(s.text)}` });
    const p = f.priority || {};
    out.push({ key: "pri", text: `The one thing to fix: ${sentence(p.text)}` });
    out.push({ key: "retry", text: `On your next take: ${sentence(f.retry)}` });
  }
  const co = a.review?.coach || {};
  const parts = (co.script || []).filter((x) => !x.fill_in && x.text);
  if (!a.challenge_mode && parts.length) {
    out.push({ key: "say", text: "Here's one way to say it. " +
      parts.map((x) => `${speakable(x.label)}: ${sentence(x.text)}`).join(" ") });
  } else if (!a.challenge_mode && co.stronger_version) {
    out.push({ key: "say", text: `Here's one way to say it. ${sentence(co.stronger_version)}` });
  }
  if (a.kind === "shadow" && a.intonation_tip) out.push({ key: "say", text: `Intonation: ${sentence(a.intonation_tip)}` });
  out.push({ key: "end", text: a.kind === "shadow" ? "Now play the clip again and shadow it once more."
    : "Now tap retry, and say it in your own words." });
  return out.filter((x) => x.text);
}

/* ------------------------------------------------------------------ player */
let run = 0, playing = false, rate = 1;

export function view() {
  try { return localStorage.getItem(VIEW_KEY) === "read" ? "read" : "listen"; } catch (_) { return "listen"; }
}
function setView(v) { try { localStorage.setItem(VIEW_KEY, v); } catch (_) {} }
/** Listen view plays the feedback as soon as it arrives; Read view waits for a tap. */
export const autoOn = () => view() === "listen";

function bestVoice() {
  const vs = (window.speechSynthesis?.getVoices() || []).filter((v) => /^en[-_]/i.test(v.lang));
  const pref = [/Google US English/i, /Samantha/i, /(Natural|Neural|Premium|Enhanced)/i, /en[-_]US/i];
  for (const re of pref) {
    const v = vs.find((x) => re.test(x.name) || re.test(x.lang));
    if (v) return v;
  }
  return vs[0] || null;
}

function mark(key) {
  document.querySelectorAll("#focusCard .fc-row, #results .score-row").forEach((el) => el.classList.remove("speaking"));
  const sel = { score: "#results .score-row", good: "#focusCard .fc-row.good", pri: "#focusCard .fc-row.pri",
    retry: "#focusCard .fc-row.retry", say: "#focusCard .fc-row.say" }[key];
  const el = sel && document.querySelector(sel);
  if (el) el.classList.add("speaking");
}

function caption(text) {
  const c = document.getElementById("vcCaption");
  if (c) { c.textContent = text || ""; c.classList.toggle("hidden", !text); }
}

function applyView(v) {
  const res = document.getElementById("results");
  if (res) { res.classList.toggle("listen-view", v === "listen"); res.classList.remove("show-text"); }
  document.querySelectorAll("#vcView button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === v));
  const more = document.getElementById("vcListenActions");
  if (more) more.classList.toggle("hidden", v !== "listen");
}

function setButton(on) {
  playing = on;
  const b = document.getElementById("vcPlay");
  if (b) { b.textContent = on ? "⏸ Stop" : "🎧 Hear my feedback"; b.setAttribute("aria-pressed", on); }
  if (!on) { mark(null); caption(""); }
}

/** Stop the spoken feedback (also called before recording, so the mic never hears the coach). */
export function stopCoach() {
  run++;
  if (playing && window.speechSynthesis) speechSynthesis.cancel();
  setButton(false);
}

export function playCoach(a, headline) {
  if (!("speechSynthesis" in window)) return;
  stopCoach();
  const mine = ++run, segs = coachScript(a, headline), voice = bestVoice();
  let i = 0;
  setButton(true);
  const next = () => {
    if (mine !== run) return;                         // stopped, or another playback took over
    if (i >= segs.length) return setButton(false);
    const seg = segs[i++];
    const u = new SpeechSynthesisUtterance(seg.text);  // one utterance per segment: long ones get cut off in Chrome
    u.lang = voice?.lang || "en-US"; u.rate = rate;
    if (voice) u.voice = voice;
    u.onstart = () => { mark(seg.key); caption(seg.text); };
    u.onend = next;
    u.onerror = () => { if (mine === run) setButton(false); };
    speechSynthesis.speak(u);
  };
  next();
}

/** The player bar above the feedback. */
export function renderVoiceCoach(a, headline) {
  const el = document.getElementById("voiceCoach");
  if (!el) return;
  if (!("speechSynthesis" in window) || !a || a.kind === "read_aloud") { el.classList.add("hidden"); return; }
  el.innerHTML = `
    <div class="vc-top">
      <div class="vc-view" id="vcView" role="group" aria-label="How to get your feedback">
        <button type="button" data-view="listen">🎧 Listen</button><button type="button" data-view="read">📖 Read</button>
      </div>
      <button class="primary" id="vcPlay" type="button" aria-pressed="false">🎧 Hear my feedback</button>
      <button class="ghost sm" id="vcRate" type="button" title="Speaking speed">${rate === 1 ? "1×" : "1.25×"}</button>
    </div>
    <p class="vc-caption hidden" id="vcCaption" aria-live="off"></p>
    <div class="vc-top" id="vcListenActions">
      <button class="primary sm" id="vcRetry" type="button">🔁 Retry now</button>
      <button class="link-btn sm" id="vcShowText" type="button">Show written feedback</button>
    </div>`;
  el.classList.remove("hidden");
  applyView(view());
  const head = () => document.getElementById("scoreHeadline")?.textContent || headline;   // includes "up 8 from last take"
  document.getElementById("vcPlay").onclick = () => (playing ? stopCoach() : playCoach(a, head()));
  document.getElementById("vcRate").onclick = (e) => {
    rate = rate === 1 ? 1.25 : 1; e.target.textContent = rate === 1 ? "1×" : "1.25×";
    if (playing) playCoach(a, head());
  };
  document.querySelectorAll("#vcView button").forEach((b) => (b.onclick = () => {
    setView(b.dataset.view); applyView(b.dataset.view);
    if (b.dataset.view === "listen" && !playing) playCoach(a, head());
    if (b.dataset.view === "read") stopCoach();
  }));
  document.getElementById("vcRetry").onclick = () => {          // the focus card's retry, even while it's folded away
    stopCoach();
    const r = document.getElementById("fcRetry") || document.getElementById("retryBtn");
    if (r) r.click();
  };
  document.getElementById("vcShowText").onclick = () => {
    const res = document.getElementById("results");
    const open = res.classList.toggle("show-text");
    document.getElementById("vcShowText").textContent = open ? "Hide written feedback" : "Show written feedback";
  };
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  speechSynthesis.onvoiceschanged = () => {};          // some browsers load voices only after this is set
}
