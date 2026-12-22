import { itineraryStops, parseItinerary } from "./itineraryParse.js";

/**
 * True when an assistant reply is a complete itinerary, so the chat offers
 * Save / Edit / Not now. It relies on the itinerary's structure (header, days,
 * timed stops), never on words in the descriptions.
 */
export function detectSaveableItineraryText(text = "") {
  const clean = String(text || "")
    .replace(/<<<MAP_STOPS_JSON>>>[\s\S]*?<<<END_MAP_STOPS_JSON>>>/g, "")
    .replace(/\*\*/g, "")
    .trim();
  if (!clean) return false;

  if (/^Updated\s+Day\s+\d+\s+only\b/i.test(clean)) return false;
  if (/\bTrip summary before I build it\b/i.test(clean)) return false;

  const firstLine = clean.split("\n").map((line) => line.trim()).find(Boolean) || "";
  const hasTitle = !/^(?:Trip dates:|Day\s+\d+\b)/i.test(firstLine);
  const dates = clean.match(/^Trip dates:\s*(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/im);
  const hasBase = /^Base:\s*.+/im.test(clean);
  const hasBudget = /\bBudget:\s*(budget|mid[-\s]?range|luxury)\b/i.test(clean);
  if (!hasTitle || !dates || !hasBase || !hasBudget) return false;

  const parsed = parseItinerary(clean);
  const days = new Set(parsed.days.map((d) => d.day)).size;
  // One day is complete only for a one-day trip; otherwise it is an excerpt of a longer plan.
  const coversTrip = days >= 2 || (days === 1 && dates[1] === dates[2]);
  return coversTrip && itineraryStops(parsed).filter((s) => s.end).length >= 2;
}
