// Unit tests for remembering where you left off (static/js/session.js). Run: node --test tests/js/*.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = readFileSync(new URL("../../static/js/session.js", import.meta.url), "utf8");
const pure = src.slice(src.indexOf("export const MAX_AGE_MS"), src.indexOf("const key ="))
  + src.slice(src.indexOf("export function isUsable"), src.indexOf("/** Forget every"));
const { isUsable, MAX_AGE_MS } = await import(`data:text/javascript,${encodeURIComponent(pure)}`);

const NOW = 1_800_000_000_000;
const ok = { v: 1, savedAt: NOW - 60_000, mode: "Interview", prompt: "Tell me about yourself." };

test("a session from the last day is picked up again", () => {
  assert.equal(isUsable(ok, NOW), true);
});

test("old, broken or foreign-shaped sessions are ignored", () => {
  assert.equal(isUsable({ ...ok, savedAt: NOW - MAX_AGE_MS - 1 }, NOW), false);
  assert.equal(isUsable({ ...ok, v: 2 }, NOW), false);
  assert.equal(isUsable({ ...ok, mode: undefined }, NOW), false);
  assert.equal(isUsable(null, NOW), false);
  assert.equal(isUsable("nonsense", NOW), false);
});
