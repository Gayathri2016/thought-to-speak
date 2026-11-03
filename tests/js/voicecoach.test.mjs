// Unit tests for static/js/voicecoach.js (the spoken feedback script). Run: node --test tests/js/*.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = readFileSync(new URL("../../static/js/voicecoach.js", import.meta.url), "utf8");
const { coachScript, speakable } = await import(`data:text/javascript,${encodeURIComponent(src)}`);

const A = {
  overall_score: 64,
  focus: { strength: { text: "Clear core definition", quote: "Agent harness is multiple agents forming a loop to complete the task and then a few more words here" },
           priority: { text: "Missing a clear step breakdown" }, retry: "Add 2–3 steps. Aim for 60–120 seconds." },
  review: { coach: { script: [{ label: "Definition", text: "An agent harness runs several AI agents in a loop.", yours: true },
                              { label: "Trade-offs", text: "[Trade-offs: add one]", fill_in: true },
                              { label: "Next step", text: "I'd suggest we start small.", yours: false }] } },
};

test("speaks score, what worked, the one fix, the retry and how to say it — in that order", () => {
  const s = coachScript(A, "A solid start. The tip below is your quickest win.");
  assert.deepEqual(s.map((x) => x.key), ["score", "good", "pri", "retry", "say", "end"]);
  assert.match(s[0].text, /^You scored 64 out of 100\. A solid start/);
  assert.match(s[1].text, /when you said, Agent harness is multiple agents/);
  assert.ok(s[1].text.includes("…"), "long quotes are shortened");
  assert.equal(s[3].text, "On your next take: Add 2 to 3 steps. Aim for 60 to 120 seconds.");
  assert.match(s[4].text, /Definition: An agent harness runs several AI agents in a loop\. Next step: I'd suggest/);
  assert.ok(!s[4].text.includes("[Trade-offs"), "fill-in placeholders are never read out");
});

test("challenge mode never reads out a rewritten answer", () => {
  const s = coachScript({ ...A, challenge_mode: true });
  assert.ok(!s.some((x) => x.key === "say"));
});

test("speakable strips emoji and symbols", () => {
  assert.equal(speakable("🔁 Retry now — then 40–75s. go → went"), "Retry now, then 40 to 75s. go becomes went");
  assert.equal(speakable("“quoted”"), "quoted");
});
