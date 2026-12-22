import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  isDismissItineraryIntent,
  isEditItineraryIntent,
  isSaveCommand,
  isSaveItineraryIntent,
  itineraryOutcome,
} from "../src/utils/chatIntents.js";
import { detectSaveableItineraryText } from "../src/utils/itineraryDetect.js";
import { buildItineraryTitle } from "../src/utils/tripMeta.js";

const cebu = readFileSync(new URL("./fixtures/cebuDayTrip.txt", import.meta.url), "utf8");
const multiDay = cebu
  .replace("to 2026-12-01", "to 2026-12-02")
  .replace("\n---\n", "\nDay 2 — Dec 2\n09:00–10:00 - Fort San Pedro - Walk the old walls.\n\n---\n");

test("a 1-day itinerary that mentions a coffee shop can be saved", () => {
  assert.equal(detectSaveableItineraryText(cebu), true);
  assert.equal(detectSaveableItineraryText(cebu.replace(/\n/g, "\r\n")), true);
  assert.equal(detectSaveableItineraryText(multiDay), true);
});

test("summaries, lists and one-day excerpts of a longer trip are not saveable", () => {
  assert.equal(detectSaveableItineraryText(""), false);
  assert.equal(detectSaveableItineraryText("**Trip summary:**\n\n- **Destination:** Cebu\n- **Budget:** Mid-range\n\nWould you like me to generate your full itinerary now?"), false);
  assert.equal(detectSaveableItineraryText("Here are some coffee shops:\n1. Bo's Coffee\n2. Tightrope"), false);
  assert.equal(detectSaveableItineraryText(cebu.replace("to 2026-12-01", "to 2026-12-03")), false);
  assert.equal(detectSaveableItineraryText(`Updated Day 1 only\n${cebu}`), false);
});

test("natural ways of asking to save are understood", () => {
  for (const text of [
    "yes save this", "yes, save it please", "ok save it", "sure, save it", "save", "Save this itinerary!", "save it for later",
    "looks good, save", "oo save", "actually ok save it please", "can you save my trip?", "I want to save this itinerary", "save this to my saved itineraries",
  ]) assert.equal(isSaveItineraryIntent(text, cebu), true, text);
  for (const text of ["yes", "yes please", "sige", "ok sure thanks"]) {
    assert.equal(isSaveItineraryIntent(text, cebu), true, text);
    assert.equal(isSaveItineraryIntent(text, "Want more food stops?"), false, text);
  }
  for (const text of ["thanks", "nice", "don't save it", "how can I save money?", "yes but change dinner", "save this but start at 5pm", "did you save it?", ""]) {
    assert.equal(isSaveItineraryIntent(text, cebu), false, text);
  }
});

test("only a plain refusal dismisses the itinerary", () => {
  for (const text of ["no", "No thanks", "not now", "maybe later", "skip", "don't save this", "ok not now"]) {
    assert.equal(isDismissItineraryIntent(text), true, text);
  }
  for (const text of ["can we start later?", "skip the museum and add a cafe", "don't skip dinner", "make the clubbing later", "no malls please", "ok", "thanks"]) {
    assert.equal(isDismissItineraryIntent(text), false, text);
  }
});

test("a change request with details goes to the AI instead of the canned edit question", () => {
  for (const text of ["edit", "edit the itinerary", "can you change this plan please", "I want to edit it"]) {
    assert.equal(isEditItineraryIntent(text), true, text);
  }
  for (const text of ["change the itinerary to 2 days", "update the plan so we start at 5pm", "change dinner"]) {
    assert.equal(isEditItineraryIntent(text), false, text);
  }
});

test("only the app's own messages close an itinerary", () => {
  assert.equal(itineraryOutcome("Saved — you can view it in **Saved Itinerary**."), "saved");
  assert.equal(itineraryOutcome("Saved as a **draft** (no dates assigned). You can edit the dates later in **Saved Itinerary**."), "saved");
  assert.equal(itineraryOutcome("Replaced **Cebu • December 1** — new itinerary saved. View it in **Saved Itinerary**."), "saved");
  assert.equal(itineraryOutcome("Okay. Tell me what you want to plan next."), "dismissed");
  assert.equal(itineraryOutcome("Your 1-day Cebu itinerary has been saved successfully!"), null);
  assert.equal(itineraryOutcome("Sure — tell me what you want to change (dates, base, budget, or a fixed time like 18:30)."), null);
  assert.equal(isSaveCommand("save it"), true);
});

test("a 1-day title shows the date once", () => {
  assert.match(buildItineraryTitle({ itineraryText: cebu, tripStartISO: "2026-12-01", tripEndISO: "2026-12-01" }), /• \S+ 1$/);
});
