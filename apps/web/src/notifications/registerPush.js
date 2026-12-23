const SAVE_TIMEOUT_MS = 10_000;

export const PUSH_MESSAGES = {
  ready: "This device will get reminder notifications.",
  denied:
    "Notifications are blocked for this site, so this device won't get them. Allow them in your browser's site settings, then try again. You'll still see reminders in the app.",
  dismissed: "Notifications aren't allowed yet. Tap Enable browser notifications and choose Allow.",
  unsupported:
    "This browser can't receive notifications. On iPhone or iPad, add TravelMate to your Home Screen and open it from there. You'll still see reminders in the app.",
  "signed-out": "Sign in to get reminder notifications on this device.",
  error: "This device couldn't be set up for notifications. Check your connection and try again.",
};

export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timed out")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function registerPush({ enable, savePushToken, clearToken, saveTimeoutMs = SAVE_TIMEOUT_MS }) {
  let out;
  try {
    out = await enable();
  } catch (e) {
    console.warn("[push] setup failed", e);
    return { status: "error", token: null };
  }

  if (!out?.ok) {
    if (out?.permission === "denied") return { status: "denied", token: null };
    if (out?.permission) return { status: "dismissed", token: null };
    if (out?.unsupported) return { status: "unsupported", token: null };
    console.warn("[push] setup failed", out?.reason, out?.error || "");
    return { status: "error", token: null };
  }

  let saved;
  try {
    // Firestore writes never settle while offline.
    saved = await withTimeout(savePushToken(out.token), saveTimeoutMs);
  } catch (e) {
    saved = { ok: false, reason: String(e) };
  }
  if (saved?.ok) return { status: "ready", token: out.token };

  // The stored token drives the "Push ready" label, so drop it when the server never got it.
  clearToken?.();
  console.warn("[push] token not saved", saved?.reason);
  return { status: saved?.reason === "not-signed-in" ? "signed-out" : "error", token: null };
}
