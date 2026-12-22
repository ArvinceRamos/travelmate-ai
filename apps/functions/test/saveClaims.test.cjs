"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSaveStatusReply, isSaveCommand, stripFalseSaveClaims } = require("../src/utils/saveClaims");

test("the model's claim that it saved a trip is replaced with how to save", () => {
  const claim =
    "Your 1-day Cebu itinerary has been saved successfully! Whenever you are ready to check transport details, just let me know.";
  const fixed = stripFalseSaveClaims(claim);
  assert.doesNotMatch(fixed, /has been saved/);
  assert.match(fixed, /Tap \*\*Save\*\*/);
  assert.match(fixed, /just let me know/);

  for (const text of ["I've saved your itinerary.", "I have successfully saved it for you!", "Done! It's saved.", "Your trip is now saved."]) {
    assert.match(stripFalseSaveClaims(text), /can’t save trips myself/, text);
  }
});

test("truthful sentences about saving are left alone", () => {
  for (const text of [
    "Once your itinerary is saved, you can set reminders.",
    "Your itinerary has not been saved yet.",
    "You saved ₱500 by taking the bus.",
    "Your saved preferences include beaches.",
    "Would you like to save this itinerary?",
  ]) {
    assert.equal(stripFalseSaveClaims(text), text);
  }
});

test("save questions are answered from what the app reported in the chat", () => {
  const itinerary = { role: "assistant", content: "Cebu • Dec 1" };
  const falseClaim = { role: "assistant", content: "Your itinerary has been saved successfully!" };
  const saved = { role: "assistant", content: "Saved — you can view it in **Saved Itinerary**." };
  assert.match(buildSaveStatusReply([itinerary, falseClaim]), /Nothing from this chat has been saved yet/);
  assert.match(buildSaveStatusReply([itinerary, saved]), /is in \*\*Saved Itinerary\*\*/);
});

test("save commands are told apart from other uses of the word", () => {
  for (const text of ["yes save this", "Save it please!", "can you save my trip", "ok, save"]) assert.equal(isSaveCommand(text), true, text);
  for (const text of ["how can I save money?", "save time by skipping the mall", "save this but change dinner"]) assert.equal(isSaveCommand(text), false, text);
});
