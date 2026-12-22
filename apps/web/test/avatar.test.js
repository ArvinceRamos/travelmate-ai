import { test } from "node:test";
import assert from "node:assert/strict";

import { AVATAR_MAX_CHARS, profilePhoto, smallestFittingAvatar } from "../src/utils/avatar.js";

const jpeg = (length) => "data:image/jpeg;base64,".padEnd(length, "A");

test("the best quality that fits is stored", () => {
  const tried = [];
  const url = smallestFittingAvatar((q) => {
    tried.push(q);
    return jpeg(q > 0.7 ? AVATAR_MAX_CHARS + 1 : 50_000);
  });
  assert.equal(url.length, 50_000);
  assert.ok(tried.length > 1);
});

test("an image that never fits or fails to encode is rejected", () => {
  assert.throws(() => smallestFittingAvatar(() => jpeg(AVATAR_MAX_CHARS + 1)), /try another/);
  assert.throws(() => smallestFittingAvatar(() => "data:,"), /try another/);
});

test("an uploaded photo wins over the Google one", () => {
  assert.equal(profilePhoto({ photoURL: "https://g/p.jpg" }, { avatarDataUrl: "data:x" }), "data:x");
  assert.equal(profilePhoto({ photoURL: "https://g/p.jpg" }, { avatarDataUrl: null }), "https://g/p.jpg");
  assert.equal(profilePhoto(null, null), "");
});
