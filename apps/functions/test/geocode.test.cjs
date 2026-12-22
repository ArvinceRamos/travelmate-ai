"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const providers = require("../src/services/freeProviders.service");

const row = (name, lat, lon) => ({
  osm_type: "node", osm_id: 7, name, display_name: `${name}, Baguio, Philippines`, lat: String(lat), lon: String(lon),
});

function mockNominatim(handler) {
  const originalFetch = global.fetch;
  const oldBase = process.env.NOMINATIM_BASE_URL;
  process.env.NOMINATIM_BASE_URL = "https://nominatim.contract.test";
  providers.clearProviderCache();
  const urls = [];
  global.fetch = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.origin !== "https://nominatim.contract.test") return originalFetch(url);
    urls.push(parsed);
    return new Response(JSON.stringify(handler(parsed)), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return {
    urls,
    originalFetch,
    restore() {
      global.fetch = originalFetch;
      if (oldBase === undefined) delete process.env.NOMINATIM_BASE_URL;
      else process.env.NOMINATIM_BASE_URL = oldBase;
      providers.clearProviderCache();
    },
  };
}

test("geocodePlace searches a bounded box around the trip base first", async () => {
  const mock = mockNominatim(() => [row("Burnham Park", 16.41, 120.59)]);
  try {
    const places = await providers.geocodePlace("Burnham Park", { lat: "16.4", lon: "120.6", limit: "3" });
    assert.equal(mock.urls.length, 1);
    assert.equal(mock.urls[0].searchParams.get("viewbox"), "120.100,16.900,121.100,15.900");
    assert.equal(mock.urls[0].searchParams.get("bounded"), "1");
    assert.equal(mock.urls[0].searchParams.get("limit"), "3");
    assert.deepEqual(places[0].location, { lat: 16.41, lng: 120.59 });
    assert.equal(places[0].provider, "nominatim");
  } finally {
    mock.restore();
  }
});

test("geocodePlace falls back to an unbounded search when the box has no match", async () => {
  const mock = mockNominatim((url) => (url.searchParams.has("viewbox") ? [] : [row("Far Away Falls", 10.3, 123.9)]));
  try {
    const places = await providers.geocodePlace("Far Away Falls", { lat: 16.4, lon: 120.6 });
    assert.equal(mock.urls.at(-1).searchParams.has("viewbox"), false);
    assert.equal(mock.urls.at(-1).searchParams.get("q"), "Far Away Falls");
    assert.equal(mock.urls.filter((u) => !u.searchParams.has("viewbox")).length, 1);
    assert.equal(places[0].name, "Far Away Falls");
  } finally {
    mock.restore();
  }
});

test("geocodePlace ignores missing or invalid coordinates and caches per box", async () => {
  const mock = mockNominatim(() => [row("Session Road", 16.41, 120.6)]);
  try {
    await providers.geocodePlace("Session Road", { lat: "", lon: "" });
    await providers.geocodePlace("Session Road", { lat: "999", lon: "120.6" });
    assert.equal(mock.urls.length, 1);
    assert.equal(mock.urls[0].searchParams.has("viewbox"), false);
    await providers.geocodePlace("Session Road", { lat: 16.4, lon: 120.6 });
    assert.equal(mock.urls.length, 2);
    assert.equal(mock.urls[1].searchParams.has("viewbox"), true);
  } finally {
    mock.restore();
  }
});

test("GET /v1/places/geocode returns places and rejects bad queries", async () => {
  const { app } = require("../app");
  const mock = mockNominatim(() => [row("Mines View Park", 16.42, 120.63)]);
  const server = app.listen(0);
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    const ok = await mock.originalFetch(`${base}/v1/places/geocode?q=Mines%20View%20Park&lat=16.4&lon=120.6`);
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.places[0].name, "Mines View Park");
    assert.deepEqual(body.data.places[0].location, { lat: 16.42, lng: 120.63 });
    assert.equal(mock.urls[0].searchParams.get("bounded"), "1");

    const empty = await mock.originalFetch(`${base}/v1/places/geocode?q=`);
    assert.equal(empty.status, 400);
    const tooLong = await mock.originalFetch(`${base}/v1/places/geocode?q=${"a".repeat(201)}`);
    assert.equal(tooLong.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    mock.restore();
  }
});

test("geocodePlace retries without the trip base's words, at most 3 calls", async () => {
  const mock = mockNominatim((url) =>
    url.searchParams.get("q") === "Kermit" && url.searchParams.has("viewbox") ? [row("Kermit", 9.788, 126.16)] : []
  );
  try {
    const places = await providers.geocodePlace("Kermit Siargao", { lat: 9.79, lon: 126.16, base: "Siargao, Philippines" });
    assert.deepEqual(mock.urls.map((u) => u.searchParams.get("q")), ["Kermit Siargao", "Kermit"]);
    assert.equal(places[0].name, "Kermit");

    mock.urls.length = 0;
    const none = await providers.geocodePlace("Shaka Siargao", { lat: 9.79, lon: 126.16, base: "Siargao" });
    assert.deepEqual(
      mock.urls.map((u) => [u.searchParams.get("q"), u.searchParams.has("viewbox")]),
      [["Shaka Siargao", true], ["Shaka", true], ["Shaka Siargao", false]]
    );
    assert.deepEqual(none, []);
  } finally {
    mock.restore();
  }
});

test("geocodePlace never searches for the trip base or generic words alone", async () => {
  const mock = mockNominatim(() => []);
  try {
    await providers.geocodePlace("Siargao", { lat: 9.79, lon: 126.16, base: "Siargao Island" });
    await providers.geocodePlace("Cloud 9 Siargao", { lat: 9.79, lon: 126.16 });
    await providers.geocodePlace("General Luna Public Market", { lat: 9.79, lon: 126.16, base: "General Luna, Siargao" });
    assert.deepEqual(mock.urls.map((u) => u.searchParams.get("q")), [
      "Siargao", "Siargao",
      "Cloud 9 Siargao", "Cloud 9", "Cloud", "Cloud 9 Siargao",
      "General Luna Public Market", "General Luna Public Market",
    ]);
  } finally {
    mock.restore();
  }
});

test("geocodePlace drops a trailing branch name before searching everywhere", async () => {
  const mock = mockNominatim((url) => (url.searchParams.get("q") === "Bo's Coffee" ? [row("Bo's Coffee", 10.315, 123.891)] : []));
  try {
    const places = await providers.geocodePlace("Bo's Coffee Capital", { lat: 10.31, lon: 123.89, base: "Cebu, Philippines" });
    assert.deepEqual(
      mock.urls.map((u) => [u.searchParams.get("q"), u.searchParams.has("viewbox")]),
      [["Bo's Coffee Capital", true], ["Bo's Coffee", true]]
    );
    assert.equal(places[0].name, "Bo's Coffee");
  } finally {
    mock.restore();
  }
});

test("stop names written for people are looked up by the place they contain", async () => {
  const known = {
    "National Museum of Fine Arts": [row("National Museum of Fine Arts", 14.587, 120.981)],
    "Rizal Park": [row("Rizal Park", 14.423, 121.006)],
    "Fort Santiago": [row("Fort Santiago", 14.594, 120.971)],
    Binondo: [row("Binondo", 14.6, 120.974)],
    "Quiapo Church": [row("Quiapo Church", 14.599, 120.984)],
    Bambike: [row("Bambike", 14.59, 120.975)],
    "The Curator": [row("The Curator", 14.554, 121.018)],
    Ilustrado: [{ ...row("Ilustrado Road", 14.526, 121.051), type: "service" }, { ...row("Ilustrado", 14.588, 120.977), type: "restaurant" }],
    "Barbara's": [{ ...row("Santa Barbara Street", 14.348, 121.062), type: "residential" }, { ...row("Barbara’s Casa Manila", 14.589, 120.975), type: "restaurant" }],
    Kultura: [row("Kultura", 14.535, 120.982)],
    "Manila Baywalk": [row("Manila Baywalk", 14.57, 120.982)],
  };
  const mock = mockNominatim((url) => known[url.searchParams.get("q")] || []);
  // The queue allows one request per second; the names matter here, not the pace.
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms === 8000 ? ms : 0, ...args);
  const find = async (q) => (await providers.geocodePlace(q, { lat: 14.5904, lon: 120.9804, base: "Manila, Philippines" }))[0]?.name;
  try {
    assert.equal(await find("Rizal Park and National Museum of Fine Arts"), "National Museum of Fine Arts", "nearest of the two");
    assert.equal(await find("Intramuros Walled City and Fort Santiago"), "Fort Santiago");
    assert.equal(await find("Binondo Walking Tour"), "Binondo");
    assert.equal(await find("Quiapo Church and Market"), "Quiapo Church");
    assert.equal(await find("Bambike Ecotours Intramuros"), "Bambike");
    assert.equal(await find("The Curator Coffee & Cocktails"), "The Curator");
    assert.equal(await find("Café Ilustrado"), "Ilustrado", "never a road");
    assert.equal(await find("Barbara's Heritage Restaurant"), "Barbara’s Casa Manila");
    assert.equal(await find("Souvenir Shopping at Silay or Kultura"), "Kultura");
    assert.equal(await find("Manila Bay Sunset Walk"), "Manila Baywalk");
    assert.equal(await find("Unknown Rooftop Lounge"), undefined);
    mock.urls.length = 0;
    await find("One Two Three Four Five Six Seven Eight Nine");
    assert.ok(mock.urls.length <= 8, `${mock.urls.length} calls`);
  } finally {
    global.setTimeout = realSetTimeout;
    mock.restore();
  }
});

test("an airport terminal stop is pinned on the airport, not on what stands inside it", async () => {
  const known = {
    "NAIA Terminal": [
      { ...row("NAIA Terminal 3 Arrivals Bay 5", 14.52, 121.014), type: "bus_stop" },
      { ...row("NAIA Terminal 2", 14.509, 121.012), type: "toilets" },
    ],
    NAIA: [{ ...row("Ninoy Aquino International Airport", 14.512, 121.022), type: "aerodrome" }],
    PITX: [{ ...row("PITX", 14.51, 120.991), type: "bus_station" }],
  };
  const mock = mockNominatim((url) => known[url.searchParams.get("q")] || []);
  const near = { lat: 14.5698, lon: 120.9893, base: "Manila, Philippines" };
  try {
    const naia = await providers.geocodePlace("NAIA Terminal Departure", near);
    assert.deepEqual(naia.map((p) => p.name), ["Ninoy Aquino International Airport"]);
    const pitx = await providers.geocodePlace("PITX Terminal Departure", near);
    assert.notEqual(pitx[0]?.resultType, "aerodrome");
  } finally {
    mock.restore();
  }
});
