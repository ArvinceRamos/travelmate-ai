import test from "node:test";
import assert from "node:assert/strict";
import { PUSH_MESSAGES, registerPush } from "../src/notifications/registerPush.js";

const token = { original: "a:b", clean: "a_b" };

test("a save that never settles is reported as an error", async () => {
  const r = await registerPush({
    enable: async () => ({ ok: true, token }),
    savePushToken: () => new Promise(() => {}),
    saveTimeoutMs: 20,
  });
  assert.equal(r.status, "error");
});

async function run(out, saved = { ok: true }) {
  const calls = { saved: [], cleared: 0 };
  const result = await registerPush({
    enable: async () => {
      if (out instanceof Error) throw out;
      return out;
    },
    savePushToken: async (t) => {
      calls.saved.push(t);
      if (saved instanceof Error) throw saved;
      return saved;
    },
    clearToken: () => calls.cleared++,
  });
  assert.ok(PUSH_MESSAGES[result.status]);
  return { ...result, calls };
}

test("a registered device is saved and reported ready", async () => {
  const r = await run({ ok: true, token });
  assert.equal(r.status, "ready");
  assert.deepEqual(r.calls, { saved: [token], cleared: 0 });
});

test("each setup failure gets its own status and saves nothing", async () => {
  const cases = [
    [{ ok: false, permission: "denied" }, "denied"],
    [{ ok: false, permission: "default" }, "dismissed"],
    [{ ok: false, unsupported: true }, "unsupported"],
    [{ ok: false, reason: "getToken failed" }, "error"],
    [new Error("boom"), "error"],
  ];
  for (const [out, status] of cases) {
    const r = await run(out);
    assert.equal(r.status, status);
    assert.equal(r.calls.saved.length, 0);
  }
});

test("a token the server never got is not reported ready", async () => {
  for (const [saved, status] of [
    [{ ok: false, reason: "not-signed-in" }, "signed-out"],
    [{ ok: false, reason: "firestore-write-failed" }, "error"],
    [new Error("offline"), "error"],
  ]) {
    const r = await run({ ok: true, token }, saved);
    assert.equal(r.status, status);
    assert.equal(r.calls.cleared, 1);
  }
});
