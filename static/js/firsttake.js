/* Thought → Speak — firsttake.js: a new visitor's first take is one friendly question and a big mic — no scenario
   pickers, tabs or settings. Everything else appears with their first feedback. */

const KEY = "tts-first-take";
export const FIRST_PROMPTS = [
  "What's one thing you're proud of this year?",
  "Tell me about your favourite place to eat, and why you love it.",
  "What's a small habit that makes your day better?",
  "Describe your perfect weekend.",
  "What's something you learned recently that surprised you?",
];

function get(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } }
function set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (_) {} }

/** Called just before a guest session starts: the next page load is their first take (or the interview helper). */
export function markFirstTake(kind = "take") { set(KEY, kind); }
/** "take", "interview" or null — read once at start-up. */
export function firstTakeKind() { return get(KEY); }

export function pickFirstPrompt(rand = Math.random) {
  return FIRST_PROMPTS[Math.floor(rand() * FIRST_PROMPTS.length) % FIRST_PROMPTS.length];
}

export function enterFirstTake() {
  document.body.classList.add("first-take");
  const hint = document.getElementById("studioHint");
  if (hint) hint.textContent = "Tap the mic and answer like you're talking to a friend. Then tap “Get my feedback”.";
  const more = document.getElementById("ftMore");
  if (more) more.onclick = (e) => { e.preventDefault(); exitFirstTake(); };
}

export function exitFirstTake() {
  document.body.classList.remove("first-take");
  set(KEY, null);
  const hint = document.getElementById("studioHint");
  if (hint) hint.textContent = "Talk the way you would to a real person — no script. You can stop and start again any time.";
}

if (typeof document !== "undefined") {
  document.addEventListener("tts:take-done", () => { if (document.body.classList.contains("first-take")) exitFirstTake(); });
}
