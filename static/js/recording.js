/* Thought → Speak — recording.js: Practice: prompts and modes, the microphone and live transcript, recording, submitting takes. */
import { track } from "./inapp.js";
import { autoOn, playCoach, stopCoach } from "./voicecoach.js";
import { $, esc, fmtTime, state } from "./core.js";
import { api, pollJob, rememberJob, submitJob } from "./api.js";
import { createTakeController } from "./takes.js";
import { createSpeechSession } from "./speech.js";
import { openLesson, renderLessonResult } from "./curriculum.js";
import { refreshDay, showTab } from "./main.js";
import { scoreHeadline } from "./habit.js";
import { SHADOW, shadowBody, shadowReady, useSample } from "./shadow.js";
import { renderAnalysis, renderComparison, renderFocus, renderLanguage, renderPronunciation, renderVoice, speak, syncMore, wordsHtml } from "./results.js";

export const READ_ALOUD = "Read aloud";
// One take → at most one analysis job (idempotency-key rules live in takes.js).
export const takes = createTakeController({
  submit: (body, key, hasAudio) => submitJob(body, hasAudio, key),
  poll: pollJob,
  onJob: (job) => rememberJob(job.id),
});
export function setMode(mode, prompt) {
  const ra = mode === READ_ALOUD;
  $("modeChips").classList.toggle("hidden", ra);
  $("customPromptBtn").classList.toggle("hidden", ra || mode === SHADOW);
  $("promptLabel").textContent = ra ? "Read this aloud" : "Your prompt";
  $("frameworkLabel").textContent = mode === SHADOW ? "Compared with the original:" : "Try this order:";
  if (ra) { document.dispatchEvent(new CustomEvent("tts:mode", { detail: mode })); return setReadAloud(prompt); }
  state.mode = mode; state.lastMode = mode;
  try { localStorage.setItem("tts-mode", mode); } catch (_) {}
  document.querySelectorAll("#modeChips .chip").forEach((c) => {
    const on = c.dataset.mode === mode; c.classList.toggle("active", on); c.setAttribute("aria-checked", on);
    if (on && c.closest("details")) c.closest("details").open = true;
  });
  const m = state.modes[mode];
  $("scenarioGoal").textContent = m.goal;
  const labels = state.ctx?.framework || m.framework;
  const target = state.ctx?.target || m.target_seconds;
  state.target = target;
  $("frameworkPills").innerHTML = (state.ctx?.frameworkName ? `<b class="small">${esc(state.ctx.frameworkName)}:</b> ` : "") +
    labels.map((f) => `<span class="pill">${esc(f)}</span>`).join("");
  $("targetTime").textContent = `· target ${target[0]}–${target[1]}s`;
  const [lo, hi] = target, max = hi * 1.5;
  $("timeTarget").style.left = `${(lo / max) * 100}%`;
  $("timeTarget").style.width = `${((hi - lo) / max) * 100}%`;
  setPrompt(prompt || m.prompts[Math.floor(Math.random() * m.prompts.length)]);
  document.dispatchEvent(new CustomEvent("tts:mode", { detail: mode }));
}

/* Practice context: a lesson exercise, today's warm-up, or a review drill. */
export function practiceWith({ mode, prompt, ctx = null, challenge = false }) {
  state.ctx = ctx;
  showTab("practice");
  setMode(mode, prompt);
  $("challenge").checked = !!challenge;
  renderCtxBanner();
}
export function clearCtx() { state.ctx = null; $("recBanner").classList.add("hidden"); }

export function setReadAloud(text) {
  state.mode = READ_ALOUD;
  $("scenarioGoal").textContent = "Read the sentence at a comfortable pace. The check measures words recognized, not individual sounds.";
  document.querySelectorAll("#modeChips .chip").forEach((c) => c.classList.remove("active"));
  const target = state.ctx?.target || [4, 15];
  state.target = target;
  $("frameworkPills").innerHTML = `<button class="ghost sm" id="hearTarget">▶ Hear it</button>
    <span class="small muted">Tap any word for its stress · then read at a natural pace</span>`;
  $("targetTime").textContent = "";
  const max = target[1] * 1.5;
  $("timeTarget").style.left = `${(target[0] / max) * 100}%`;
  $("timeTarget").style.width = `${((target[1] - target[0]) / max) * 100}%`;
  setPrompt(text);
  $("promptText").innerHTML = wordsHtml(text, state.ctx?.focus || []);
  $("hearTarget").onclick = () => speak(state.prompt, 0.85);
}
export function renderCtxBanner() {
  const c = state.ctx, b = $("recBanner");
  if (!c) { b.classList.add("hidden"); return; }
  const back = c.kind === "lesson" ? `<button class="ghost sm" id="ctxBack">← Lesson</button>` : `<button class="ghost sm" id="ctxBack">← Today</button>`;
  b.innerHTML = `<div><b>${esc(c.title)}</b>${c.constraint ? ` — ${esc(c.constraint)}` : ""}
      ${c.steps?.length ? `<div class="small muted">${c.steps.map(esc).join(" · ")}</div>` : ""}</div>
    <div class="row gap-s">${back}<button class="ghost sm" id="closeBanner" aria-label="Leave this exercise">✕</button></div>`;
  b.classList.remove("hidden");
  $("closeBanner").onclick = () => { clearCtx(); setMode(state.lastMode || "Interview"); };
  $("ctxBack").onclick = () => {
    if (c.from === "pronounce") return showTab("pronounce");
    showTab("learn"); if (c.kind === "lesson") openLesson(c.lessonId);
  };
  if (c.from === "pronounce") $("ctxBack").textContent = "← Drills";
}

export function setPrompt(p) {
  state.prompt = p; state.customPrompt = false;
  $("promptText").textContent = p; $("promptText").classList.remove("hidden");
  $("promptEdit").classList.add("hidden");
  $("customPromptBtn").textContent = "✎ Custom";
  newChain();
}

export function newChain() {
  state.chainId = null; state.takeNo = 1; state.lastAttempt = null;
  $("takeLabel").textContent = "Take 1";
  $("previousTakeCard").classList.add("hidden");
  $("compareCard").classList.add("hidden");
  resetTake();
}

export function resetTake() {
  state.lastJobId = null;
  stopRecording();
  state.speech?.discard();                    // late results from the old take must not fill the next one
  $("transcript").value = ""; $("interim").classList.add("hidden");
  state.audioChunks = []; $("audioLen").textContent = "";
  state.elapsed = 0; state.spokeSeconds = 0; renderTimer(); setRecordButton(false);
  takes.reset();                              // a new take gets a new idempotency key
  $("transcriptVersions").classList.add("hidden");
  $("browserTranscript").textContent = "";
  $("status").textContent = "";
}

$("newPromptBtn").onclick = async () => {
  if (state.ctx?.prompts?.length > 1) {  // lessons cycle through their own prompts
    const ps = state.ctx.prompts, i = ps.indexOf(state.prompt);
    const next = ps[(i + 1) % ps.length];
    if (state.mode === READ_ALOUD) setReadAloud(next); else setPrompt(next);
    return;
  }
  if (state.mode === READ_ALOUD) { clearCtx(); return setMode(state.lastMode || "Everyday Conversation"); }
  clearCtx(); setMode(state.mode);
  const r = await api(`/api/prompt?mode=${encodeURIComponent(state.mode)}&exclude=${encodeURIComponent(state.prompt)}`);
  setPrompt(r.prompt);
  if (state.mode === SHADOW) useSample(r.prompt);
};
$("customPromptBtn").onclick = () => {
  if (!state.customPrompt) {
    state.customPrompt = true;
    $("promptEdit").value = ""; $("promptEdit").classList.remove("hidden"); $("promptText").classList.add("hidden");
    $("customPromptBtn").textContent = "✓ Use this"; $("promptEdit").focus();
  } else {
    const v = $("promptEdit").value.trim();
    if (v) setPrompt(v); else { state.customPrompt = false; $("promptText").classList.remove("hidden"); $("promptEdit").classList.add("hidden"); $("customPromptBtn").textContent = "✎ Custom"; }
  }
};
$("clearBtn").onclick = resetTake;
$("retryBtn").onclick = startRetry;
$("freshBtn").onclick = () => $("newPromptBtn").click();

export function startRetry() {
  if (!state.lastAttempt) return;
  state.takeNo = state.lastAttempt.attempt_no + 1;
  $("takeLabel").textContent = `Take ${state.takeNo}`;
  $("previousTakeText").textContent = state.lastAttempt.transcript;
  $("previousTakeCard").classList.remove("hidden");
  resetTake();
  $("status").textContent = "New take — same prompt. Focus on the next challenge.";
  $("transcript").scrollIntoView({ behavior: "smooth", block: "center" });
}

/* ------------------------------------------------------------------ speech + timer */
const SR_LANGS = { "en-US": "English (US)", "en-GB": "English (UK)", "en-IN": "English (India)",
                   "en-AU": "English (Australia)", "en-CA": "English (Canada)" };
export function speechLang() {
  try { const v = localStorage.getItem("tts-sr-lang"); if (SR_LANGS[v]) return v; } catch (_) {}
  return "en-US";
}
function setupLangPicker() {
  const sel = $("srLang");
  if (!sel) return;
  sel.innerHTML = Object.entries(SR_LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  sel.value = speechLang();
  sel.onchange = () => {
    try { localStorage.setItem("tts-sr-lang", sel.value); } catch (_) {}
    if (state.rec) state.rec.lang = sel.value;      // takes effect on the next take (or restart)
  };
}
export function setupSpeech() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!navigator.mediaDevices?.getUserMedia) {
    $("recordBtn").disabled = true;
    $("status").textContent = "Microphone recording isn't available in this browser. You can type or paste.";
  }
  setupLangPicker();
  if (!SR) {
    state.noSR = true;
    $("srLangRow")?.classList.add("hidden");
    $("status").textContent = state.config.transcriber === "none"
      ? "No live transcript in this browser and no Whisper configured — use Chrome/Edge, or type your answer."
      : "Live transcript unavailable here — your recording will be transcribed by Whisper after you stop.";
    return;
  }
  const rec = new SR();
  rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
  rec.lang = speechLang();
  // The box shows confirmed words plus, in the moment, the words still being recognised — so text keeps up with
  // you. Only confirmed words are kept: the live tail is replaced as the browser settles on what you said.
  let live = 0;                                    // length of the unconfirmed tail currently shown in the box
  const confirmedText = () => {
    const ta = $("transcript");
    if (live > ta.value.length) live = 0;          // the box was cleared ("Start over") since
    return ta.value.slice(0, ta.value.length - live);
  };
  state.speech = createSpeechSession({
    recognition: rec,
    append: (finalText) => {
      const base = confirmedText().trim();
      $("transcript").value = (base ? base + " " : "") + finalText;
      live = 0;
    },
    preview: (interim) => {
      const base = confirmedText();
      const tail = interim ? (base.trim() ? " " : "") + interim : "";
      $("transcript").value = base + tail;
      live = tail.length;
      $("interim").classList.add("hidden");
    },
    error: (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "network" && state.recording && (state.srRetries = (state.srRetries || 0) + 1) <= 5) {
        $("status").textContent = "Connection blip — still recording. Keep talking.";   // the restart below resumes it
        return;
      }
      stopRecording();
      if (e.error === "not-allowed") track("mic_blocked");
      $("status").textContent = e.error === "not-allowed"
        ? "Microphone permission denied. Allow mic access in your browser."
        : e.error === "network" ? "The browser's speech service isn't reachable. Your recording is saved — tap “Get my feedback”, or type your answer."
        : `Speech error: ${e.error}`;
    },
    ended: () => { if (state.recording) { try { state.speech.start(); } catch (_) { setTimeout(() => { try { state.speech.start(); } catch (_) {} }, 150); } } },
    timedOut: () => { $("transcriptNote").textContent = "The browser did not confirm the last words in time. Review the ending before analyzing; unconfirmed words were not added."; },
  });
  state.rec = rec;
}

$("recordBtn").onclick = () => (state.recording ? stopRecording() : startRecording());

export async function startRecording() {
  if (state.recording || state.starting || state.analyzing || takes.busy) return;
  state.starting = true;
  stopCoach();                                     // the microphone must never hear the spoken feedback
  let listening = false;
  try {
    await state.speech?.stop();
    state.srRetries = 0;
    $("transcript").readOnly = true;              // the box fills as you speak; edit it after you stop
    if (state.speech) { try { state.speech.start(); listening = true; } catch (_) {} }
    await startCapture();
  } catch (e) {
    if (listening) state.speech.discard();
    $("transcript").readOnly = false;
    track("mic_blocked");
    $("status").textContent = e.name === "NotAllowedError" ? "Microphone permission denied. Allow mic access in your browser."
      : `Could not open the microphone: ${e.message}`;
    return;
  } finally {
    state.starting = false;
  }
  state.recording = true;
  track("record_start");
  if (state.speech && !listening) { try { state.speech.start(); } catch (_) {} }
  setRecordButton(true);
  $("status").textContent = "Listening… speak naturally.";
  state.tickStart = performance.now();
  state.timerId = setInterval(renderTimer, 250);
}

/* Browser speech-to-text has no full stops or capitals: add them once you stop (your words stay the same). */
export async function punctuateTranscript() {
  const box = $("transcript"), text = box.value;
  if (text.split(/\s+/).filter(Boolean).length < 4) return;   // the server leaves well-punctuated text alone
  try {
    const r = await api("/api/punctuate", { method: "POST", body: JSON.stringify({ text }) });
    if (r.text && box.value === text && !state.recording) box.value = r.text;   // you may have typed meanwhile
  } catch (_) { /* keep the unpunctuated text */ }
}

export function stopRecording() {
  if (!state.recording) return state.speech?.stop() || Promise.resolve();
  state.recording = false;
  const drained = state.speech?.stop() || Promise.resolve();
  stopCapture();
  state.elapsed += (performance.now() - state.tickStart) / 1000;
  state.spokeSeconds = state.elapsed;
  clearInterval(state.timerId);
  setRecordButton(false);
  $("transcript").readOnly = false;
  $("interim").classList.add("hidden");
  $("status").textContent = "Stopped. Tap “Get my feedback” when you're ready — or tap the mic to keep going.";
  renderTimer();
  return drained.then(punctuateTranscript);
}

export function setRecordButton(on) {
  const b = $("recordBtn");
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", String(on));
  b.querySelector(".rec-label").textContent = on ? "Tap to stop" : (state.elapsed > 0 ? "Keep talking" : "Tap to speak");
  if (!on) b.style.setProperty("--lvl", "0");
}

export function currentSeconds() {
  return state.elapsed + (state.recording ? (performance.now() - state.tickStart) / 1000 : 0);
}
export function renderTimer() {
  const s = currentSeconds();
  $("timer").textContent = fmtTime(s);
  const lvl = Math.min(1, Math.sqrt(state.peakLevel) * 2.6);
  $("levelFill").style.width = `${lvl * 100}%`;
  if (state.recording) $("recordBtn").style.setProperty("--lvl", lvl.toFixed(2));   // the halo follows your voice
  state.peakLevel = 0;
  const secs = audioSeconds();
  $("audioLen").textContent = secs ? `${secs.toFixed(1)}s recorded` : "";
  const hi = state.target?.[1] || 120;
  $("timeFill").style.width = `${Math.min(100, (s / (hi * 1.5)) * 100)}%`;
}

/* ------------------------------------------------------------------ analyze */
$("analyzeBtn").onclick = analyze;
export async function analyze() {
  if (takes.busy || state.analyzing) return;
  state.analyzing = true;
  const recordDisabled = $("recordBtn").disabled;
  $("recordBtn").disabled = true;
  $("analyzeBtn").disabled = true;
  try {
    await stopRecording();                      // recognition may send the last words after stop()
    const transcript = $("transcript").value.trim();
    const hasAudio = audioSeconds() > 1.5;
    const canTranscribe = state.config.transcriber !== "none";
    if (state.mode === SHADOW && !shadowReady()) {
      $("status").textContent = "Paste the lines you're shadowing first (step 1), so the coach can compare you with the speaker.";
      return;
    }
    const minWords = state.mode === READ_ALOUD || state.mode === SHADOW ? 1 : 3;
    if (transcript.split(/\s+/).filter(Boolean).length < minWords && !(hasAudio && canTranscribe)) {
      $("status").textContent = hasAudio ? "No transcript captured — use Chrome/Edge for live transcription, set up Whisper, or type your answer."
        : "Speak or type a few sentences first.";
      return;
    }
    if (state.customPrompt) { const v = $("promptEdit").value.trim(); if (v) setPromptKeepChain(v); }
    $("analyzeBtn").disabled = true;
    $("status").textContent = hasAudio ? (canTranscribe ? "Transcribing and analyzing your voice…" : "Analyzing your voice…") : "Analyzing…";
    const body = {
      transcript, mode: state.mode, prompt: state.prompt,
      challenge_mode: $("challenge").checked,
      duration_seconds: state.spokeSeconds > 3 ? Math.round(state.spokeSeconds) : null,
      chain_id: state.chainId,
      kind: state.ctx?.kind || "free",
      lesson_id: state.ctx?.kind === "lesson" ? state.ctx.lessonId : null,
      target_text: state.mode === READ_ALOUD ? state.prompt : null,
    };
    if (state.mode === READ_ALOUD && body.kind === "free") body.kind = "read_aloud";
    if (state.mode === SHADOW && body.kind === "free") Object.assign(body, shadowBody());
    showJobResult(await takes.run(body, hasAudio));
  } catch (e) {
    // a network error keeps the take's key, so pressing Analyze again re-attaches to the same job
    $("status").textContent = e.status ? e.message : `${e.message || "Connection problem"} — press Analyze to try again.`;
    if (e.status === 429) document.dispatchEvent(new CustomEvent("tts:limit", { detail: e.message }));
  } finally {
    state.analyzing = false;
    $("recordBtn").disabled = recordDisabled;
    $("analyzeBtn").disabled = false;
  }
}

export function showJobResult(job, { restored = false } = {}) {
  rememberJob(null);
  const r = job.result;
  if (r && job.id) state.lastJobId = job.id;     // remembered, so a refresh brings this feedback back
  if (job.status === "failed" || !r) {          // failed, or the take was deleted — the next Analyze is a new job
    $("status").textContent = job.error || "Analysis failed — please try again.";
    return;
  }
  if (r.attempt) {
    state.lastAttempt = r.attempt; state.chainId = r.attempt.chain_id;
    $("transcript").value = r.attempt.transcript;   // show exactly what was analyzed (Whisper text if used)
  }
  const liveDraft = r.analysis.voice?.browser_transcript;
  $("transcriptVersions").classList.toggle("hidden", !liveDraft || liveDraft === r.attempt?.transcript);
  $("browserTranscript").textContent = liveDraft || "";
  $("transcriptNote").textContent = r.analysis.voice
    ? `Transcript used: ${r.analysis.voice.transcript_source}. Recognition can change words or omit fillers. Compare with the recording in Your voice.`
    : "Coaching uses the text in the box. Filler counts describe that text, not every sound you may have spoken.";
  renderAnalysis(r.analysis);
  const delta = r.comparison?.deltas?.overall;
  $("scoreHeadline").textContent = scoreHeadline(r.analysis.overall_score, typeof delta === "number" ? delta : null);
  if (r.attempt) renderVoice(r.analysis.voice, r.attempt.id); else $("voiceCard").classList.add("hidden");
  renderPronunciation(r.analysis);
  renderLanguage(r.analysis);
  renderLessonResult(r.lesson_result, r.program);
  renderFocus(r.analysis);
  syncMore();
  if (r.comparison) renderComparison(r.comparison, r.attempt.chain_id);
  else $("compareCard").classList.add("hidden");
  $("status").textContent = !r.attempt ? "Analyzed (not saved)." : r.attempt.attempt_no > 1
    ? "Compared with your previous take ↓" : "Saved. Now retry — don't copy, re-speak.";
  if (restored) {                                   // back after a refresh: show it quietly, no replay or celebration
    $("status").textContent = "Here's where you left off — your last feedback is below. Tap the mic to try again.";
    return;
  }
  if (r.attempt) refreshDay({ celebrate: true });   // the day strip and the daily-goal moment
  document.dispatchEvent(new Event("tts:take-done"));
  if (autoOn()) playCoach(r.analysis, $("scoreHeadline").textContent);   // hear it, no reading needed
  if (innerWidth < 900) $("resultsCard").scrollIntoView({ behavior: "smooth" });
}

// After a refresh or a dropped connection, pick up the analysis that was still running.
export async function resumeActiveJob() {
  let id = null;
  try { id = localStorage.getItem("tts-active-job"); } catch (_) {}
  if (!id) {
    const active = await api("/api/jobs?active=true").catch(() => []);
    id = active[0]?.id;
  }
  if (!id) return;
  showTab("practice");
  $("status").textContent = "Finishing the analysis you started…";
  $("analyzeBtn").disabled = true;
  try { showJobResult(await takes.resume(id)); }
  catch (_) { rememberJob(null); $("status").textContent = ""; }
  finally { $("analyzeBtn").disabled = false; }
}
export function setPromptKeepChain(p) {
  state.prompt = p; state.customPrompt = false;
  $("promptText").textContent = p; $("promptText").classList.remove("hidden"); $("promptEdit").classList.add("hidden");
  $("customPromptBtn").textContent = "✎ Custom";
}

/* ------------------------------------------------------------------ real audio capture (v4) */
export const WORKLET_SRC = `class TTSRec extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
}
registerProcessor("tts-rec", TTSRec);`;

export async function startCapture() {
  const stream = await navigator.mediaDevices.getUserMedia({
    // Auto gain on: in Chrome the recogniser shares this microphone's settings, and with AGC off a soft voice
    // reached it too quietly and words were missed. (Volume trends are measured relative to your own level.)
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "tts-rec");
  const mute = ctx.createGain(); mute.gain.value = 0;      // keep the node pulled without playing back
  node.port.onmessage = (e) => {
    const d = e.data; state.audioChunks.push(d);
    let sum = 0; for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
    state.peakLevel = Math.max(state.peakLevel, sum / d.length);
  };
  src.connect(node); node.connect(mute); mute.connect(ctx.destination);
  state.audioRate = ctx.sampleRate;
  state.cap = { stream, ctx, src, node, mute };
  $("micLabel").textContent = "Recording";
}

export function stopCapture() {
  const c = state.cap; if (!c) return;
  try { c.src.disconnect(); c.node.disconnect(); c.mute.disconnect(); } catch (_) {}
  c.stream.getTracks().forEach((t) => t.stop());
  c.ctx.close();
  state.cap = null;
  $("micLabel").textContent = "Mic off"; $("levelFill").style.width = "0";
}

export function audioSeconds() {
  let n = 0; for (const c of state.audioChunks) n += c.length;
  return n / (state.audioRate || 48000);
}

export function encodeWav(chunks, rate, outRate = 16000) {
  let n = 0; for (const c of chunks) n += c.length;
  const pcm = new Float32Array(n); let o = 0;
  for (const c of chunks) { pcm.set(c, o); o += c.length; }
  const ratio = rate / outRate, outLen = Math.floor(n / ratio);
  const buf = new ArrayBuffer(44 + outLen * 2), v = new DataView(buf);
  const w = (p, s) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + outLen * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, outRate, true); v.setUint32(28, outRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, outLen * 2, true);
  for (let i = 0; i < outLen; i++) {
    // average the source samples that fall into this output sample (simple anti-aliasing)
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0; for (let j = a; j < b && j < n; j++) sum += pcm[j];
    const x = Math.max(-1, Math.min(1, sum / (b - a)));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
