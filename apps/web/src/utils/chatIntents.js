// What a short message means while an itinerary is waiting to be saved. Anything
// that carries more detail ("skip the museum", "start later") goes to the AI.

const YES = "yes|yeah|yep|yup|y|ok|okay|sure|oo|sige|ge|alright|go ahead|please do|do it";
const FILLER = "actually|hey|please|pls|plz|thanks|thank you|nice|great|good|perfect|awesome|cool|looks good|love it";
const NO = "no|n|nope|nah|not now|not yet|not today|later|maybe later|skip|skip it|skip saving|dismiss|dismiss it|never ?mind";
const SAVE_OBJECT =
  "(?: (?:it|this|that|the|my|our)(?: (?:one|itinerary|trip|plan|schedule))?| (?:itinerary|trip|plan))?";

const phrase = (words) => new RegExp(`^(?:(?:${words})(?: |$))+$`);
const YES_RE = phrase(`${YES}|${FILLER}`);
const FILLER_RE = phrase(FILLER);
const NO_RE = phrase(`${NO}|${FILLER}|ok|okay|for now|(?:don t|dont|do not) save${SAVE_OBJECT}`);
const SAVE_RE = new RegExp(
  `^(?:(?:${YES}|${FILLER}|and|then|now|just|i want to|i want you to|i would like to|i d like to|let s|lets|can you|could you|can we|can i|kindly) )*` +
    `save${SAVE_OBJECT}` +
    "(?: (?:to|in|into|on)(?: (?:my|the))?(?: saved)? (?:itinerary|itineraries|trips?|list|account))?" +
    `(?: (?:${FILLER}|now|na|for me|for later))*$`
);
const EDIT_RE =
  /^(?:(?:yes|ok|okay|no|please|pls|can you|could you|can we|can i|i want to|i would like to|i d like to|let s|lets) )*(?:edit|change|update|modify|revise)(?: (?:it|this|that|the|my|our))?(?: (?:itinerary|trip|plan|schedule))?(?: (?:please|pls|first))*$/;

function normalize(text = "") {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** A message that says "save" outright ("yes save this", "ok save it please"). */
export function isSaveCommand(text) {
  return SAVE_RE.test(normalize(text));
}

export function isSaveItineraryIntent(text, previousAssistantText = "") {
  const t = normalize(text);
  if (SAVE_RE.test(t)) return true;
  return (
    /\b(?:would you like to save|do you want to save|save this itinerary)\b/i.test(String(previousAssistantText || "")) &&
    YES_RE.test(t) &&
    !FILLER_RE.test(t)
  );
}

/** "Edit this" with no details; a real change request is left for the AI. */
export function isEditItineraryIntent(text) {
  return EDIT_RE.test(normalize(text));
}

export function isDismissItineraryIntent(text) {
  const t = normalize(text);
  return NO_RE.test(t) && !YES_RE.test(t);
}

/** What an app message did with the itinerary above it: "saved", "dismissed" or null. */
export function itineraryOutcome(text) {
  const t = String(text || "").trim();
  if (
    /^Saved [—-] you can view it in \*\*Saved Itinerary\*\*/i.test(t) ||
    /^Saved as a \*\*draft\*\*/i.test(t) ||
    /^Replaced \*\*.+\*\* [—-] new itinerary saved/i.test(t)
  ) {
    return "saved";
  }
  if (/^Okay\. Tell me what you want to plan next\./i.test(t)) return "dismissed";
  return null;
}
