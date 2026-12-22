"use strict";

// The 1-day Cebu chat from the bug report: "Lodging: Local day trip", bold summary
// labels, "Origin & Start", and a club OpenStreetMap does not know.
const test = require("node:test");
const assert = require("node:assert/strict");

Object.assign(process.env, {
  AI_PROVIDER: "gemini",
  AI_BASE_URL: "https://ai.contract.test",
  AI_MODEL: "stub",
  GEMINI_API_KEY: "stub",
  AI_FALLBACK_PROVIDER: "",
});
const { llmChat } = require("../src/services/llm.service");
const { extractDeterministicTripFieldsFromText } = require("../src/services/intake.understand");

const ASK = "create me a 1 day itinerary starting now, cebu, with friends, mid range, want to experience tops and clubbing here in cebu";
const SUMMARY = `**Trip summary:**

- **Destination:** Cebu (Cebu City)
- **Dates:** December 1, 2026 (1 day)
- **Travelers:** Friends
- **Budget:** Mid-range
- **Origin & Start:** Cebu, starting now
- **Lodging:** Local day trip (no stay needed)
- **Transport:** Local transport only
- **Special requests:** Visit Tops Lookout and experience Cebu clubbing

Would you like me to generate your full itinerary now?`;
const ITINERARY = `Cebu (Cebu City) • Dec 1
Trip dates: 2026-12-01 to 2026-12-01
Base: Cebu City • Style: time-based • Budget: mid-range

Day 1 — Dec 1
15:00–16:00 - Temple of Leah - Explore the grand Roman-style architecture.
16:30–18:30 - Tops Lookout - Watch the sunset over Metro Cebu.
19:15–21:00 - House of Lechon - Savor famous Cebuano roasted pork for dinner.
21:30–23:45 - The Distillery Cebu - Experience the local nightlife and clubbing scene with friends.`;

const CHAT = [{ role: "user", content: ASK }, { role: "assistant", content: SUMMARY }, { role: "user", content: "yes" }];
const options = { appContext: { timezone: "Asia/Manila", todayISO: "2026-12-01" } };

async function withStubs(run) {
  const originalFetch = global.fetch;
  let aiCalls = 0;
  global.fetch = async (url) => {
    if (!String(url).startsWith("https://ai.contract.test")) return new Response("[]", { status: 200 });
    aiCalls += 1;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ITINERARY }] } }] }), { status: 200 });
  };
  try {
    return { reply: await run(), aiCalls };
  } finally {
    global.fetch = originalFetch;
  }
}

test("a local day trip has no transfer cost, counts nightlife and keeps the requested club", async () => {
  const { reply } = await withStubs(() => llmChat(CHAT, options));
  assert.match(reply, /Major transfer \+ local transfers:\*\* Not applicable for a local trip/);
  assert.match(reply, /\*\*Nightlife:\*\* ₱500–₱1,500/);
  assert.match(reply, /Estimated total per person:\*\* ~₱3,700–₱8,250/);
  assert.match(reply, /The Distillery Cebu/);
});

test("'yes save this' never reaches the model", async () => {
  const messages = [...CHAT, { role: "assistant", content: ITINERARY }, { role: "user", content: "yes save this" }];
  const { reply, aiCalls } = await withStubs(() => llmChat(messages, options));
  assert.equal(aiCalls, 0);
  assert.match(reply, /Nothing from this chat has been saved yet/);
});

test("'starting now' is today's date; a named date still wins", () => {
  const today = { todayISO: "2026-12-01" };
  assert.equal(extractDeterministicTripFieldsFromText(ASK, today).date, "2026-12-01");
  assert.equal(extractDeterministicTripFieldsFromText("3 days in Bohol starting December 20", today).date, "2026-12-20");
  assert.equal(extractDeterministicTripFieldsFromText("3 days in Bohol", today).date, undefined);
});
