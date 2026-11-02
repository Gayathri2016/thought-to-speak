// Unit tests for static/js/inapp.js (social-app browser detection). Run: node --test tests/js/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = readFileSync(new URL("../../static/js/inapp.js", import.meta.url), "utf8");
const { inAppBrowser, isAndroid, chromeIntent } = await import(`data:text/javascript,${encodeURIComponent(src)}`);

const LINKEDIN_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.30.1";
const LINKEDIN_ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 [LinkedInApp]";
const FACEBOOK = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const CHROME = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";

test("spots social-app browsers and leaves real browsers alone", () => {
  assert.equal(inAppBrowser(LINKEDIN_IOS), "LinkedIn");
  assert.equal(inAppBrowser(LINKEDIN_ANDROID), "LinkedIn");
  assert.equal(inAppBrowser(FACEBOOK), "Facebook");
  assert.equal(inAppBrowser(SAFARI), null);
  assert.equal(inAppBrowser(CHROME), null);
  assert.equal(inAppBrowser(""), null);
});

test("Android gets a link that opens the same page in Chrome", () => {
  assert.equal(isAndroid(LINKEDIN_ANDROID), true);
  assert.equal(isAndroid(LINKEDIN_IOS), false);
  assert.equal(chromeIntent({ host: "thoughttospeak.duckdns.org", pathname: "/", search: "" }),
    "intent://thoughttospeak.duckdns.org/#Intent;scheme=https;package=com.android.chrome;end");
});
