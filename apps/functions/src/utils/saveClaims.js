"use strict";

// Only the web app can save a trip, and it writes one of these lines to the chat
// when it does. The model must never announce a save itself.
const APP_SAVED_RE =
  /^(?:Saved [—-] you can view it in|Saved as a \*\*draft\*\*|Replaced \*\*.+\*\* [—-] new itinerary saved|That itinerary is already saved)/i;

const TRIP = "(?:itinerary|trip|plan|schedule)";
const FALSE_SAVE_RES = [
  new RegExp(`\\b${TRIP}\\b[^.!?\\n]{0,40}\\b(?:has been|have been|is now|was|is|are)\\s+(?:now\\s+|already\\s+|successfully\\s+)*saved\\b`, "i"),
  new RegExp(`\\b(?:i|we)(?:['’]ve| have)?\\s+(?:now\\s+|just\\s+|already\\s+|successfully\\s+)*saved\\s+(?:it|this|that|(?:your|the|this)\\b[^.!?\\n]{0,40}\\b${TRIP})\\b`, "i"),
  /^(?:(?:done|great|perfect|all set|okay|ok|got it)[^a-z]*)?(?:it['’]s|it is|it has been|successfully)\s+(?:now\s+|been\s+|successfully\s+)*saved\b/i,
];

const HOW_TO_SAVE = "I can’t save trips myself. Tap **Save** under the itinerary, and it will appear in **Saved Itinerary**.";

const SAVE_OBJECT = "(?: (?:it|this|that|the|my|our)(?: (?:one|itinerary|trip|plan|schedule))?| (?:itinerary|trip|plan))?";
const LEAD = "actually|yes|yeah|yep|yup|ok|okay|sure|oo|sige|please|pls|just|and|now|can you|could you|i want to|let s|lets";
const SAVE_COMMAND_RE = new RegExp(`^(?:(?:${LEAD}) )*save${SAVE_OBJECT}(?: (?:please|pls|now|thanks|thank you|for me|for later))*$`);

function isSaveCommand(text = "") {
  return SAVE_COMMAND_RE.test(String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim());
}

/** Whether the app itself reported a save in this chat. */
function appReportedSave(messages = []) {
  return (Array.isArray(messages) ? messages : []).some(
    (m) => m?.role === "assistant" && APP_SAVED_RE.test(String(m.content || "").trim())
  );
}

/** Truthful answer to "save this" or "did you save it?". */
function buildSaveStatusReply(messages = []) {
  return appReportedSave(messages)
    ? "The last trip you saved in this chat is in **Saved Itinerary**. To save a newer version, tap **Save** under that itinerary."
    : `Nothing from this chat has been saved yet. ${HOW_TO_SAVE}`;
}

/** Replace sentences in which the model claims it saved the trip. */
function stripFalseSaveClaims(reply = "") {
  const text = String(reply || "");
  if (!/\bsaved\b/i.test(text)) return text;
  let replaced = false;
  const out = text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => {
          if (!FALSE_SAVE_RES.some((rx) => rx.test(sentence)) || /\b(?:not|never|once|after|when|if|until|haven['’]t|hasn['’]t|isn['’]t|wasn['’]t)\b/i.test(sentence)) return sentence;
          if (replaced) return "";
          replaced = true;
          return HOW_TO_SAVE;
        })
        .filter(Boolean)
        .join(" ")
    )
    .join("\n");
  return replaced ? out.trim() : text;
}

module.exports = { buildSaveStatusReply, isSaveCommand, stripFalseSaveClaims };
