// Unit tests for the Shadowing helpers (static/js/shadow.js). Run: node --test tests/js/*.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = readFileSync(new URL("../../static/js/shadow.js", import.meta.url), "utf8");
const pure = src.slice(src.indexOf("/** \"1:25\""), src.indexOf("/** Extra fields"));
const { parseClip, safeLink, words } = await import(`data:text/javascript,${encodeURIComponent(pure)}`);

test("clip length in the forms people type", () => {
  assert.equal(parseClip("0:45"), 45);
  assert.equal(parseClip("1:25"), 85);
  assert.equal(parseClip("85"), 85);
  assert.equal(parseClip("1m 5s"), 65);
  assert.equal(parseClip("2 min"), 120);
  assert.equal(parseClip(""), null);
  assert.equal(parseClip("soon"), null);
  assert.equal(parseClip("0:00"), null);
});

test("only https links can be opened", () => {
  assert.equal(safeLink("https://www.youtube.com/watch?v=abc"), "https://www.youtube.com/watch?v=abc");
  assert.equal(safeLink("javascript:alert(1)"), null);
  assert.equal(safeLink("http://example.com"), null);
  assert.equal(safeLink("not a link"), null);
});

test("word count", () => {
  assert.equal(words("  Good evening.  Tonight we begin "), 5);
  assert.equal(words(""), 0);
});
