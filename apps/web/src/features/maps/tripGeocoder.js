// Finds the coordinates of an itinerary's stops. Runs right after a trip is saved
// or edited, and again on the map page for anything still unresolved.

import { getApiJson } from "../../services/apiClient.js";
import { placesTextSearch } from "../../services/mapsService.js";
import { itineraryStops } from "../../utils/itineraryParse.js";
import { buildMapGeo, readMapGeo, resolveTripPlaces, stopQueries, usableFuzzyHits } from "./tripGeo.js";

const CACHE_MAX_ITEMS = 300;
const FALLBACK_TIMEOUT_MS = 6000;
const FALLBACK_PAUSE_MS = 2 * 60 * 1000;
const lookups = new Map();
let fallbackPausedUntil = 0;

async function lookup(query, { center, base }) {
  let backendFailed = false;
  // The backend's Nominatim queue takes ~1 s each; public Photon can take 10+ s, so it is only the fallback.
  try {
    const params = new URLSearchParams({ q: query, limit: "5" });
    if (center) {
      params.set("lat", String(center.lat));
      params.set("lon", String(center.lng));
    }
    if (base) params.set("base", base);
    const result = await getApiJson(`/v1/places/geocode?${params}`);
    const hits = (result?.data?.places || [])
      .filter((p) => Number.isFinite(p?.location?.lat) && Number.isFinite(p?.location?.lng))
      .map((p) => ({ name: p.name, address: p.address, position: p.location }));
    if (hits.length) return hits;
  } catch {
    backendFailed = true;
  }
  // Photon can hang or be down; the main lookup's "no match" then stands on its own.
  const result = Date.now() < fallbackPausedUntil
    ? { ok: false }
    : await placesTextSearch({ query, center, maxResultCount: 5, signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS) });
  if (!result.ok) {
    if (Date.now() >= fallbackPausedUntil) fallbackPausedUntil = Date.now() + FALLBACK_PAUSE_MS;
    if (backendFailed) throw new Error("lookup-failed");
    return [];
  }
  const hits = usableFuzzyHits(query, result.places, { center, base });
  // "No match" is stored for good, so only report it when the main lookup really answered.
  if (!hits.length && backendFailed) throw new Error("lookup-failed");
  return hits;
}

/** Shared by both callers, so opening the map while a trip is still being located repeats no request. */
export async function geocodeTripStop(query, { center = null, base = "", signal } = {}) {
  const key = JSON.stringify([query, center?.lat ?? null, center?.lng ?? null, base]);
  let request = lookups.get(key);
  if (!request) {
    request = lookup(query, { center, base });
    lookups.set(key, request);
    request.catch(() => lookups.delete(key));
    if (lookups.size > CACHE_MAX_ITEMS) lookups.delete(lookups.keys().next().value);
  }
  const hits = await request;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return hits;
}

export function deriveAnchorLabel(itinerary) {
  const title = String(itinerary?.title || "").replace(/^\[Draft\]\s*/i, "").trim();
  const text = String(itinerary?.text || "").trim();

  let base = title.includes("•") ? title.split("•")[0].trim() : title;

  if (!base || base.length < 3 || /^(trip|itinerary|saved itinerary)$/i.test(base)) {
    const m = text.match(/\bBase:\s*([^•\n\r]+)/i);
    if (m && m[1]) base = String(m[1]).trim();
  }

  if (!base) {
    const first = text.split(/\r?\n/)[0] || "";
    if (first.includes("•")) base = first.split("•")[0].trim();
  }

  // "Cebu (Cebu City)" matches unrelated buildings; "Cebu" matches the place.
  base = base.replace(/\s*\([^)]*\)/g, "").trim() || base;
  if (!base) return "";

  const lower = `${title}\n${text}`.toLowerCase();
  const phHint =
    /\bphp\b/.test(lower) ||
    /\bphilippin/.test(lower) ||
    /\bmanila\b|\bcebu\b|\bdavao\b|\bbaguio\b|\bboracay\b|\bsiargao\b|\bintramuros\b|\brizal park\b|\broxas\b/.test(lower);

  if (/,/.test(base)) return base;
  if (phHint) return `${base}, Philippines`;
  return base;
}

export function tripAnchorLabel(itinerary) {
  return String(itinerary?.anchor?.query || "").trim() || deriveAnchorLabel(itinerary);
}

/** Look up every stop without a stored location. Resolves to the new mapGeo, or null when nothing changed. */
export async function locateItinerary(itinerary) {
  const queries = stopQueries(itineraryStops(itinerary?.text || ""));
  const { anchor, places: known } = readMapGeo(itinerary);
  if (![...queries.keys()].some((k) => !known[k])) return null;

  const found = { anchor, places: {} };
  await resolveTripPlaces({
    queries,
    known,
    anchor,
    anchorLabel: tripAnchorLabel(itinerary),
    search: geocodeTripStop,
    onAnchor: (a) => (found.anchor = a),
    onPlace: (k, p) => (found.places[k] = p),
  });
  if (!Object.keys(found.places).length) return null;
  return buildMapGeo({ anchor: found.anchor, places: { ...known, ...found.places }, queries });
}
