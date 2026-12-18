// Unit tests for the first-take prompt picker and the interview question queue. Run: node --test tests/js/*.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const ft = readFileSync(new URL("../../static/js/firsttake.js", import.meta.url), "utf8");
const { FIRST_PROMPTS, pickFirstPrompt } = await import(`data:text/javascript,${encodeURIComponent(ft)}`);
// interview.js imports app modules; test its pure helper on its own
const iv = readFileSync(new URL("../../static/js/interview.js", import.meta.url), "utf8");
const pure = iv.slice(iv.indexOf("export function nextQuestion"), iv.indexOf("function render"));
const { nextQuestion } = await import(`data:text/javascript,${encodeURIComponent(pure)}`);

test("first take uses a short, friendly everyday question", () => {
  assert.ok(FIRST_PROMPTS.length >= 3);
  assert.equal(pickFirstPrompt(() => 0), FIRST_PROMPTS[0]);
  assert.equal(pickFirstPrompt(() => 0.9999), FIRST_PROMPTS[FIRST_PROMPTS.length - 1]);
  assert.ok(FIRST_PROMPTS.every((p) => p.split(" ").length <= 14));
});

test("the next interview question skips ones already practised and wraps around", () => {
  const s = { questions: [1, 2, 3, 4, 5], done: [], current: -1 };
  assert.equal(nextQuestion(s), 0);
  assert.equal(nextQuestion({ ...s, current: 0, done: [0] }), 1);
  assert.equal(nextQuestion({ ...s, current: 4, done: [4, 0] }), 1);
  assert.equal(nextQuestion({ ...s, current: 2, done: [0, 1, 2, 3, 4] }), -1);
  assert.equal(nextQuestion(null), -1);
});
