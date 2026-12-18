/* Thought → Speak — interview.js: paste a job description, get the 5 questions that interviewer is most likely to
   ask, and practise each one out loud (Interview mode: STAR feedback). The set is kept on this device. */
import { $, esc, state } from "./core.js";
import { api } from "./api.js";
import { setPrompt } from "./recording.js";

const KEY = "tts-interview";
let set = null;            // {role, company, questions:[{question, why}], done:[i], current:i, source}

function load() { try { set = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (_) { set = null; } }
function save() { try { set ? localStorage.setItem(KEY, JSON.stringify(set)) : localStorage.removeItem(KEY); } catch (_) {} }

/** Index of the next question not yet practised, or -1. Pure, for tests. */
export function nextQuestion(s) {
  if (!s?.questions?.length) return -1;
  for (let k = 1; k <= s.questions.length; k++) {
    const i = ((s.current ?? -1) + k) % s.questions.length;
    if (!(s.done || []).includes(i)) return i;
  }
  return -1;
}

function render() {
  const box = $("ivBox");
  if (!box) return;
  if (!set) {
    box.innerHTML = `
      <button class="iv-open" id="ivOpen" type="button" aria-expanded="false">
        <span aria-hidden="true">🎯</span> <b>Got a real interview?</b> Paste the job description and practise the 5 questions they're most likely to ask.
      </button>
      <div class="iv-form hidden" id="ivForm">
        <label for="ivJD" class="small"><b>Job description</b> <span class="muted">· paste the whole posting</span></label>
        <textarea id="ivJD" rows="6" maxlength="16000" placeholder="Paste the job posting here: title, responsibilities, requirements…"></textarea>
        <div class="row gap-s wrap-row">
          <button class="primary" id="ivGo" type="button">Get my 5 questions</button>
          <span class="small muted" id="ivStatus" aria-live="polite"></span>
        </div>
        <p class="small muted iv-note">${state.config?.provider && state.config.provider !== "local"
          ? "The AI coach reads the posting to write your questions (see Privacy)." : "Questions are written on this server from the posting's own words."}</p>
      </div>`;
    $("ivOpen").onclick = () => openForm();
    $("ivGo").onclick = generate;
    return;
  }
  const done = new Set(set.done || []);
  const title = [set.role, set.company].filter(Boolean).join(" · ") || "Your interview";
  box.innerHTML = `
    <div class="iv-head row between wrap-row">
      <span><span aria-hidden="true">🎯</span> <b>${esc(title)}</b> <span class="small muted">· ${done.size} of ${set.questions.length} practised</span></span>
      <button class="link-btn sm" id="ivReset" type="button">Paste a different job</button>
    </div>
    <ol class="iv-list">${set.questions.map((q, i) => `
      <li class="${i === set.current ? "current" : ""} ${done.has(i) ? "done" : ""}">
        <div class="iv-q">${done.has(i) ? '<span class="iv-tick" aria-label="practised">✓</span> ' : ""}${esc(q.question)}
          ${q.why ? `<span class="small muted iv-why">${esc(q.why)}</span>` : ""}</div>
        <button class="${i === set.current ? "primary" : "ghost"} sm" data-iv="${i}" type="button">${i === set.current ? "Practising" : done.has(i) ? "Again" : "Practise"}</button>
      </li>`).join("")}</ol>`;
  $("ivReset").onclick = () => { set = null; save(); render(); openForm(); };
  box.querySelectorAll("[data-iv]").forEach((b) => (b.onclick = () => practise(+b.dataset.iv)));
}

export function openForm() {
  if (set) return;
  $("ivForm")?.classList.remove("hidden");
  $("ivOpen")?.setAttribute("aria-expanded", "true");
  setTimeout(() => $("ivJD")?.focus(), 0);
}

async function generate() {
  const jd = $("ivJD").value.trim(), btn = $("ivGo");
  btn.disabled = true; $("ivStatus").textContent = "Reading the job description…";
  try {
    const r = await api("/api/interview/questions", { method: "POST", body: JSON.stringify({ job_description: jd }) });
    set = { role: r.role, company: r.company, questions: r.questions, done: [], current: -1, source: r.source };
    save(); practise(0);
  } catch (e) {
    $("ivStatus").textContent = e.message;
  } finally { btn.disabled = false; }
}

function practise(i) {
  if (!set?.questions?.[i]) return;
  set.current = i; save();
  setPrompt(set.questions[i].question);
  render();
  document.getElementById("recordBtn")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function onMode(mode) {
  const box = $("ivBox");
  if (!box) return;
  box.classList.toggle("hidden", mode !== "Interview");
  if (mode === "Interview") render();
}

export function initInterview() {
  load();
  document.addEventListener("tts:mode", (e) => onMode(e.detail));
  document.addEventListener("tts:take-done", () => {
    if (!set || state.mode !== "Interview" || set.questions[set.current]?.question !== state.prompt) return;
    if (!set.done.includes(set.current)) set.done.push(set.current);
    save(); render();
    const n = nextQuestion(set);
    const fresh = document.getElementById("freshBtn");
    document.getElementById("ivNextBtn")?.remove();
    if (n >= 0 && fresh) {                            // a "next question" button beside "New prompt"
      const b = document.createElement("button");
      b.id = "ivNextBtn"; b.className = "primary"; b.type = "button";
      b.textContent = `Next interview question (${n + 1} of ${set.questions.length})`;
      b.onclick = () => { b.remove(); practise(n); };
      fresh.after(b);
    }
  });
  onMode(state.mode);
}
