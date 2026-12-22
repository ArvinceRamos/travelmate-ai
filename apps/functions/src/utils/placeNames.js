"use strict";

// Itinerary stops are written for people ("Binondo Walking Tour", "Quiapo Church and
// Market"); map data knows only the place itself. These helpers derive simpler names.

function words(text) {
  return String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().match(/[a-z0-9]+/g) || [];
}

const GENERIC_PLACE_WORDS = new Set([
  "the", "and", "public", "market", "beach", "resort", "hotel", "inn", "city", "town", "park", "island",
  "restaurant", "cafe", "bar", "street", "road", "boulevard", "mall", "church", "falls", "bay", "port", "pier",
  "terminal", "station", "airport", "center", "centre", "plaza", "proper",
]);

// "Kermit Siargao" with base "Siargao, Philippines" -> "Kermit": Nominatim finds nothing
// when a stop name carries the trip area's words. Not when only generic words would
// remain ("General Luna Public Market" -> "Public Market" matches any market nearby).
function stripBaseWords(query, base) {
  const drop = new Set(words(base).filter((w) => w.length > 2));
  if (!drop.size) return "";
  const kept = String(query || "").trim().split(/\s+/).filter((part) => {
    const w = words(part);
    return !w.length || !w.every((x) => drop.has(x));
  });
  const text = kept.join(" ").replace(/^[\s,.-]+|[\s,.-]+$/g, "");
  const distinctive = words(text).some((w) => w.length > 1 && !GENERIC_PLACE_WORDS.has(w));
  return distinctive && text.toLowerCase() !== String(query || "").trim().toLowerCase() ? text : "";
}

const PLACE_TYPE_WORDS = new Set([
  "restaurant", "cafe", "coffee", "bar", "grill", "bakery", "hotel", "resort", "inn", "hostel", "mall", "market",
  "church", "museum", "park", "garden", "gardens", "beach", "falls", "club", "pub",
]);

// "Bo's Coffee Capital" -> "Bo's Coffee": a trailing branch or area name that map data
// rarely has. Only when what remains still ends in a kind of place.
function dropBranchWord(query) {
  const parts = String(query || "").trim().split(/\s+/);
  if (parts.length < 3) return "";
  const last = words(parts[parts.length - 1])[0] || "";
  const kept = parts.slice(0, -1);
  const newLast = words(kept[kept.length - 1])[0] || "";
  if (GENERIC_PLACE_WORDS.has(last) || PLACE_TYPE_WORDS.has(last) || !PLACE_TYPE_WORDS.has(newLast)) return "";
  const text = kept.join(" ");
  return words(text).some((w) => w.length > 1 && !GENERIC_PLACE_WORDS.has(w) && !PLACE_TYPE_WORDS.has(w)) ? text : "";
}

const LEADING_ACTIVITY_RE =
  /^.*\b(?:shopping|breakfast|brunch|lunch|dinner|snacks?|merienda|coffee|drinks|meal|stopover|stop|walk|stroll|tour|check[- ]?in|visit)\s+(?:at|in|around|along|through|to|near)\s+/i;
const TRAILING_ACTIVITY_RE =
  /(?:\s+(?:self[- ]guided|guided|walking|food|heritage|cultural|historical|city|island|sunset|sunrise|scenic|evening|night|morning|bike|bicycle|boat|street\s+food))*\s+(?:tours?|walk|stroll|crawl|visit|hopping|departure|arrival|check[- ]?in|check[- ]?out|transfer|shopping|experience|sightseeing|viewing|exploration|trip)$/i;

function isDistinctive(text, baseWords) {
  return words(text).some(
    (w) => w.length > 1 && !GENERIC_PLACE_WORDS.has(w) && !PLACE_TYPE_WORDS.has(w) && !baseWords.has(w)
  );
}

function withoutActivity(query) {
  return String(query || "").trim().replace(LEADING_ACTIVITY_RE, "").replace(TRAILING_ACTIVITY_RE, "").trim();
}

/** "The Curator Coffee" -> ["The Curator"]; "Bambike Ecotours Intramuros" -> ["Bambike Ecotours", "Bambike"]. */
function shortened(name) {
  const parts = name.split(/\s+/).filter(Boolean);
  const isType = (part) => words(part).every((w) => PLACE_TYPE_WORDS.has(w));
  const out = [];
  if (parts.length > 2 && isType(parts[parts.length - 1]) && !/^the$/i.test(parts[0])) {
    out.push(`${parts[0]} ${parts[parts.length - 1]}`);
  }
  while (parts.length > 1 && isType(parts[0])) parts.shift();
  while (parts.length > 1 && isType(parts[parts.length - 1])) parts.pop();
  for (let n = parts.length; n >= 1; n -= 1) {
    // A short single word ("Far", "Sky") matches too much.
    if (n > 1 || words(parts[0]).join("").length >= 5) out.push(parts.slice(0, n).join(" "));
  }
  return out;
}

/**
 * Simpler names to look up, best first. Each entry is tried together; `check` marks
 * guesses whose results must pass isLikelyStop ("airport": only an airport will do).
 */
function simplerNames(query, base = "") {
  const full = String(query || "").trim();
  const baseWords = new Set(words(base).filter((w) => w.length > 2));
  const seen = new Set([full.toLowerCase()]);
  const steps = [];
  const add = (names, check) => {
    const fresh = names.map((n) => n.trim()).filter((n) => {
      const key = n.toLowerCase();
      if (!n || seen.has(key) || (check && !isDistinctive(n, baseWords))) return false;
      seen.add(key);
      return true;
    });
    if (fresh.length) steps.push({ names: fresh, check });
  };

  // "NAIA Terminal Departure": searching the terminal returns bus bays and taxi stands,
  // the airport code alone returns the airport.
  const code = full.match(/\b[A-Z]{3,5}\b/);
  if (code && /\b(?:airport|terminal|departure|arrival|flight)\b/i.test(full)) add([code[0]], "airport");

  // "Manila Bay Sunset Walk" is mapped as "Manila Baywalk".
  if (/\bbay\b.*\bwalk$/i.test(full)) add([full.replace(/\s+bay\b.*$/i, " Baywalk")], false);

  const stripped = stripBaseWords(full, base);
  add([stripped], false);
  add([dropBranchWord(stripped || full)], false);

  const place = withoutActivity(full);
  const parts = place.split(/\s+(?:and|or)\s+|\s*[&+/]\s*|,\s+/i).filter((p) => isDistinctive(p, baseWords)).slice(0, 2);
  add(parts.length ? parts : [place], true);

  // A shortened airport name only matches unrelated places nearby.
  if (!/\bairport\b/i.test(full)) for (const name of shortened(parts[0] || place)) add([name], true);
  return steps;
}

const NOT_A_STOP_TYPES = new Set([
  "bay", "sea", "ocean", "strait", "residential", "service", "tertiary", "secondary", "primary", "trunk",
  "motorway", "unclassified", "living_street", "track", "path", "bus_stop", "house", "toilets", "parking", "taxi", "atm",
]);

/** Whether a result for a simplified name can still be the stop that was asked for. */
function isLikelyStop(query, base, place, check = true) {
  const type = String(place?.resultType || "").toLowerCase();
  if (check === "airport") return type === "aerodrome";
  const asked = words(query);
  if (NOT_A_STOP_TYPES.has(type) && !/\b(?:street|st|road|avenue|ave|boulevard|blvd)\b/i.test(query)) return false;
  if ((type === "aerodrome" || type === "terminal") && asked.includes("terminal")) return true;
  const known = new Set([...asked, ...words(base)]);
  const named = words(place?.name).filter(
    (w) => w.length > 1 && !GENERIC_PLACE_WORDS.has(w) && !PLACE_TYPE_WORDS.has(w)
  );
  if (!named.length) return false;
  if (named.every((w) => known.has(w))) return true;
  // "Barbara's Heritage Restaurant" is mapped as the restaurant "Barbara's Casa Manila".
  return asked.includes(type) && PLACE_TYPE_WORDS.has(type) && asked.find((w) => w !== "the") === named[0];
}

module.exports = { isLikelyStop, simplerNames, stripBaseWords };
