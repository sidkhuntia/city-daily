/**
 * The open services behind a survey. None needs a key, and none is told
 * anything but a place. Each caller decides what to do when one is down.
 */
import type { LngLat, MediaAsset, SourceRef } from "../../shared/types";
import type { Economy, Journey, JourneyLeg } from "../../shared/walk";
import { AIRPORTS } from "../data/airports";
import { CURRENCIES } from "../data/currencies";
import { metresBetween } from "./geo";
import {
  plainText,
  readListings,
  type Fame,
  type Listing,
  type OsmElement,
} from "./places";

const AGENT = "neighbourhood-walks/1.0";
/** The main service, two independent mirrors, then the main one's machines. */
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
];

async function getJson<T>(url: string, init: RequestInit = {}, ms = 12_000) {
  const response = await fetch(url, {
    ...init,
    headers: { "User-Agent": AGENT, ...init.headers },
    signal: AbortSignal.timeout(ms),
  });
  if (!response.ok) {
    throw new Error(`${new URL(url).host} answered ${response.status}`);
  }
  return (await response.json()) as T;
}

/** Tries each server until one answers. */
export async function readMap(query: string): Promise<OsmElement[]> {
  const failures: string[] = [];
  const started = Date.now();
  for (const [i, server] of [...OVERPASS, OVERPASS[0]].entries()) {
    // The main server refuses overlapping requests; a short wait clears it.
    if (i === OVERPASS.length) await new Promise((r) => setTimeout(r, 5000));
    try {
      const body = await getJson<{ elements?: OsmElement[]; remark?: string }>(
        server,
        { method: "POST", body: new URLSearchParams({ data: query }) },
        // One server sometimes hangs while the next would answer in a second.
        18_000,
      );
      if (body.elements?.length || !body.remark) {
        console.log(
          `${new URL(server).host} answered after ${Date.now() - started} ms`,
        );
        return body.elements ?? [];
      }
      failures.push(`${server}: ${body.remark}`);
    } catch (error) {
      failures.push(String(error));
    }
  }
  throw new Error(`No map server answered: ${failures.join("; ")}`);
}

export interface Located {
  name: string;
  city: string;
  country: string;
  countryCode: string;
  center: LngLat;
}

interface NominatimPlace {
  lat: string;
  lon: string;
  name?: string;
  category?: string;
  addresstype?: string;
  address?: Record<string, string>;
}

const AREA_TYPES =
  /^(city|town|village|hamlet|municipality|borough|city_district|district|suburb|quarter|neighbourhood|city_block|residential|locality|island|state|province|county|region)$/;

/** Reads an area's name and place from its map id. Null when it is not an area. */
export async function locate(key: string): Promise<Located | null> {
  const params = new URLSearchParams({
    osm_ids: key.toUpperCase(),
    format: "jsonv2",
    addressdetails: "1",
    "accept-language": "en",
  });
  const [place] = await getJson<NominatimPlace[]>(
    `https://nominatim.openstreetmap.org/lookup?${params}`,
  );
  const address = place?.address;
  if (!place?.name || !address || !AREA_TYPES.test(place.addresstype ?? "")) {
    return null;
  }
  const city =
    // Tokyo's wards are cities on the map, but nobody visits "Taito".
    (address["ISO3166-2-lvl4"] === "JP-13" ? "Tokyo" : undefined) ??
    address.city ??
    address.town ??
    address.municipality ??
    address.province ??
    address.state ??
    address.village ??
    "";
  return {
    name: place.name,
    // "Greater London" and "City of Edinburgh" are authorities, not names.
    city: city === place.name ? "" : city.replace(/^(Greater|City of) /, ""),
    country: address.country ?? "",
    countryCode: (address.country_code ?? "").toUpperCase(),
    center: [Number(place.lon), Number(place.lat)],
  };
}

/**
 * Wikimedia allows about ten requests a minute from one address, so everything
 * is asked for in one request per site, and a refusal is waited out.
 */
async function askWiki<T>(url: string, init: RequestInit = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      ...init,
      headers: { "User-Agent": AGENT, ...init.headers },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return (await response.json()) as T;
    const wait = Number(response.headers.get("retry-after") ?? 10);
    if (response.status !== 429 || attempt === 2 || !(wait <= 65)) {
      throw new Error(`${new URL(url).host} answered ${response.status}`);
    }
    await new Promise((resolve) => setTimeout(resolve, (wait + 1) * 1000));
  }
}

interface WikiPage {
  title: string;
  pageimage?: string;
  canonicalurl?: string;
  revisions?: { slots: { main: { content?: string } } }[];
}

/** Pages by the title they were asked for, following redirects. */
async function readWiki(
  host: "en.wikipedia.org" | "en.wikivoyage.org",
  titles: string[],
): Promise<Map<string, WikiPage>> {
  interface Rename {
    from: string;
    to: string;
  }
  const params = new URLSearchParams({
    action: "query",
    titles: titles.join("|"),
    prop: "revisions|pageimages|info",
    rvprop: "content",
    rvslots: "main",
    piprop: "name",
    pilicense: "free",
    pilimit: "50",
    inprop: "url",
    redirects: "1",
    format: "json",
    formatversion: "2",
  });
  const { query } = await askWiki<{
    query?: {
      normalized?: Rename[];
      redirects?: Rename[];
      pages?: WikiPage[];
    };
  }>(`https://${host}/w/api.php?${params}`);
  const renames = new Map(
    [...(query?.normalized ?? []), ...(query?.redirects ?? [])].map((r) => [
      r.from,
      r.to,
    ]),
  );
  const pages = new Map((query?.pages ?? []).map((p) => [p.title, p]));
  const found = new Map<string, WikiPage>();
  for (const asked of titles) {
    let title = asked;
    for (let hop = 0; hop < 3; hop++) title = renames.get(title) ?? title;
    const page = pages.get(title);
    if (page?.revisions) found.set(asked, page);
  }
  return found;
}

const wikitextOf = (page: WikiPage) =>
  page.revisions?.[0]?.slots.main.content ?? "";

/** How widely each place is known, from one Wikidata query. */
export async function readFame(ids: string[]): Promise<Map<string, Fame>> {
  const items = [...new Set(ids)].slice(0, 400).map((id) => `wd:${id}`);
  if (items.length === 0) return new Map();
  const query = `SELECT ?item ?n ?title ?d WHERE {
  VALUES ?item { ${items.join(" ")} }
  ?item wikibase:sitelinks ?n .
  OPTIONAL { ?a schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title }
  OPTIONAL { ?item schema:description ?d FILTER(LANG(?d) = "en") }
}`;
  type Row = Record<
    "item" | "n" | "title" | "d",
    { value: string } | undefined
  >;
  const body = await askWiki<{ results: { bindings: Row[] } }>(
    "https://query.wikidata.org/sparql",
    {
      method: "POST",
      headers: { Accept: "application/sparql-results+json" },
      body: new URLSearchParams({ query }),
    },
  );
  return new Map(
    body.results.bindings.map((row): [string, Fame] => [
      row.item?.value.split("/").pop() ?? "",
      {
        languages: Number(row.n?.value ?? 0),
        ...(row.title ? { article: row.title.value } : {}),
        ...(row.d ? { description: row.d.value } : {}),
      },
    ]),
  );
}

export interface Article {
  text: string;
  source: SourceRef;
  /** File name of the lead picture, always freely licensed. */
  image?: string;
}

/** Wikipedia articles as plain prose, by title. */
export async function readArticles(
  titles: string[],
): Promise<Map<string, Article>> {
  if (titles.length === 0) return new Map();
  const pages = await readWiki("en.wikipedia.org", titles);
  const articles = new Map<string, Article>();
  for (const [title, page] of pages) {
    const text = proseOf(wikitextOf(page));
    if (text.length < 120) continue;
    articles.set(title, {
      text,
      source: {
        title: page.title,
        url:
          page.canonicalurl ??
          `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
        publisher: "Wikipedia",
        retrievedAt: new Date().toISOString(),
      },
      // A drawing is a logo or a plan, not a view.
      ...(page.pageimage && !/\.svg$/i.test(page.pageimage)
        ? { image: page.pageimage }
        : {}),
    });
  }
  return articles;
}

/** Photographs from Wikimedia Commons with the credit their licences require. */
export async function readPhotos(
  files: { key: string; file: string; alt: string }[],
): Promise<Map<string, MediaAsset>> {
  const photos = new Map<string, MediaAsset>();
  if (files.length === 0) return photos;
  const params = new URLSearchParams({
    action: "query",
    titles: files.map((f) => `File:${f.file}`).join("|"),
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
    iiurlwidth: "960",
    format: "json",
    formatversion: "2",
  });
  const body = await askWiki<{
    query?: {
      pages?: {
        title: string;
        imageinfo?: {
          thumburl?: string;
          thumbwidth?: number;
          thumbheight?: number;
          descriptionurl?: string;
          extmetadata?: Record<string, { value: string }>;
        }[];
      }[];
    };
  }>(`https://commons.wikimedia.org/w/api.php?${params}`);
  const infos = new Map(
    (body.query?.pages ?? []).map((p) => [p.title, p.imageinfo?.[0]]),
  );
  for (const { key, file, alt } of files) {
    const info = infos.get(`File:${file.replace(/_/g, " ")}`);
    const meta = info?.extmetadata;
    if (!info?.thumburl || !meta?.LicenseShortName) continue;
    const page = info.descriptionurl ?? "https://commons.wikimedia.org/";
    const src = info.thumburl.split("?")[0];
    photos.set(key, {
      key,
      src,
      // 500 is the other width Wikimedia keeps ready.
      srcSmall: src.replace("/960px-", "/500px-"),
      width: info.thumbwidth ?? 960,
      height: info.thumbheight ?? 640,
      alt,
      author:
        plainText(meta.Artist?.value ?? "").slice(0, 60) || "Unknown author",
      sourceUrl: page,
      license: plainText(meta.LicenseShortName.value).slice(0, 30),
      licenseUrl: meta.LicenseUrl?.value ?? page,
      modifications: "Resized",
    });
  }
  return photos;
}

export interface Guidebook {
  listings: Listing[];
  intro: { text: string; source: SourceRef } | null;
}

/** Hand-written listings from the Wikivoyage pages for an area and its city. */
export async function readGuidebook(
  name: string,
  city: string,
): Promise<Guidebook> {
  const titles = city
    ? [`${city}/${name}`, name, city]
    : [name, `${name}/Centre`, `${name}/Center`];
  const pages = await readWiki("en.wikivoyage.org", titles);
  const book: Guidebook = { listings: [], intro: null };
  const read = new Set<string>();
  for (const page of pages.values()) {
    if (read.has(page.title)) continue;
    read.add(page.title);
    const source: SourceRef = {
      title: `${page.title.replace("/", ", ")} travel guide`,
      url: `https://en.wikivoyage.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
      publisher: "Wikivoyage",
      retrievedAt: new Date().toISOString(),
    };
    book.listings.push(...readListings(wikitextOf(page), source));
    const text = introOf(wikitextOf(page));
    if (!book.intro && text.length > 80) {
      book.intro = { text: text.slice(0, 900), source };
    }
  }
  return book;
}

/** Wikitext without pictures, tables or templates. */
function bareText(wikitext: string): string {
  let bare = wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>/]*\/>/g, "")
    .replace(/<ref[\s\S]*?<\/ref>/g, "")
    .replace(/<gallery[\s\S]*?<\/gallery>/g, "")
    // Measurements are part of the sentence they sit in.
    .replace(/\{\{(?:convert|cvt)\|([\d.,]+)\|([^|}]+)[^{}]*\}\}/gi, "$1 $2")
    .replace(/\{\{(?:lang|langx)\|[^|{}]*\|([^|{}]*)[^{}]*\}\}/gi, "$1")
    .replace(/\{\{nihongo\d?\|([^|{}]*)[^{}]*\}\}/gi, "$1")
    .replace(/\{\{(?:circa|c\.)\|([^|{}]*)[^{}]*\}\}/gi, "around $1");
  // Templates nest, so peel them from the inside out.
  for (let i = 0; i < 8 && /\{\{[^{}]*\}\}/.test(bare); i++) {
    bare = bare.replace(/\{\{[^{}]*\}\}/g, "");
  }
  return bare
    .replace(/\{\|[\s\S]*?\n\|\}/g, "")
    .replace(/\[\[(?:File|Image):[^[\]]*(?:\[\[[^\]]*\]\][^[\]]*)*\]\]/gi, "")
    .replace(/\[\[Category:[^\]]*\]\]/gi, "");
}

/** An article's sentences, without its headings, lists and end matter. */
export function proseOf(wikitext: string): string {
  const body = bareText(wikitext).split(
    /\n==+ *(?:See also|References|Notes|Citations|Sources|External links|Gallery|Further reading|Bibliography) *==+/i,
  )[0];
  return plainText(
    body
      .split("\n")
      .filter((line) => !/^\s*[=*#:;|!]/.test(line))
      .join(" "),
  )
    .replace(/\S+\.(?:jpe?g|png|svg|gif)\b/gi, "")
    .replace(/\s*\(\s*[;,]?\s*\)/g, "")
    .trim();
}

/** The prose before the first listing: the lead and the "Understand" section. */
export function introOf(wikitext: string): string {
  const bare = bareText(wikitext);
  const lead = bare.split(/\n==[^=]/)[0];
  const understand = /\n==\s*Understand\s*==\n([\s\S]*?)(?=\n==[^=]|$)/.exec(
    bare,
  );
  return plainText(
    `${lead} ${understand?.[1] ?? ""}`
      .replace(/={2,}[^=\n]+={2,}/g, " ")
      .replace(/\n[*#:;]/g, " "),
  );
}

/** The closest big airport within reach, or null. */
export function nearestAirport(center: LngLat) {
  let best: { code: string; name: string; at: LngLat; metres: number } | null =
    null;
  for (const line of AIRPORTS.split("\n")) {
    const [code, name, lat, lng] = line.split("|");
    const at: LngLat = [Number(lng), Number(lat)];
    const metres = metresBetween(center, at);
    if (metres < 110_000 && metres < (best?.metres ?? Infinity)) {
      best = { code, name, at, metres };
    }
  }
  return best;
}

/** Where passengers come out: the airport's own point is on the runway. */
export async function airportDoor(at: LngLat): Promise<LngLat> {
  const terminals = (
    await readMap(
      `[out:json][timeout:12];nwr(around:5000,${at[1]},${at[0]})[aeroway=terminal];out center tags;`,
    )
  )
    .map((el) => ({
      at:
        el.center ??
        (el.lat === undefined ? null : { lat: el.lat, lon: el.lon! }),
      name: `${el.tags?.name ?? ""} ${el.tags?.ref ?? ""}`,
    }))
    .filter((t) => t.at !== null && !/cargo|private|general|vip/i.test(t.name));
  const first = terminals.find((t) => /\b1\b/.test(t.name)) ?? terminals[0];
  return first?.at ? [first.at.lon, first.at.lat] : at;
}

/** The part of a bilingual stop name a listener can read. */
const readablePart = (name: string | undefined) =>
  name
    ?.replace(/[\u0370-\u1dff\u2e80-\uffef]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s/()-]+|[\s/(-]+$/g, "")
    .trim() || undefined;

const LEG_MODES: [RegExp, JourneyLeg["mode"]][] = [
  [/^WALK$/, "walk"],
  [/SUBWAY|METRO/, "metro"],
  [/TRAM/, "tram"],
  [/BUS|COACH/, "bus"],
  [/RAIL|SUBURBAN|FUNICULAR/, "train"],
  [/FERRY/, "ferry"],
];

interface Itinerary {
  duration: number;
  legs: {
    mode: string;
    duration: number;
    routeShortName?: string;
    displayName?: string;
    to?: { name?: string };
  }[];
}

/** Quick and simple beats merely quick: a change costs six minutes. */
export function bestJourney(
  itineraries: Itinerary[],
  from: string,
  to: string,
): Journey | null {
  const rides = (i: Itinerary) =>
    i.legs.filter((l) => l.mode !== "WALK").length;
  const [best] = itineraries
    .filter((i) => rides(i) > 0)
    .sort(
      (a, b) => a.duration + rides(a) * 360 - (b.duration + rides(b) * 360),
    );
  if (!best) return null;
  return {
    from,
    to,
    minutes: Math.round(best.duration / 60),
    legs: best.legs
      .map((leg): JourneyLeg => {
        const line = readablePart(leg.routeShortName || leg.displayName);
        const stop = readablePart(leg.to?.name);
        return {
          mode: LEG_MODES.find(([p]) => p.test(leg.mode))?.[1] ?? "other",
          minutes: Math.max(1, Math.round(leg.duration / 60)),
          ...(line ? { line } : {}),
          ...(stop && stop !== "END" && stop !== "START" ? { to: stop } : {}),
        };
      })
      .filter((leg) => leg.mode !== "walk" || leg.minutes > 1),
  };
}

/** Public transport on the given departure time, from Transitous. */
export async function planJourney(
  from: { name: string; at: LngLat },
  to: { name: string; at: LngLat },
  departAt: number,
): Promise<Journey | null> {
  const params = new URLSearchParams({
    fromPlace: `${from.at[1]},${from.at[0]}`,
    toPlace: `${to.at[1]},${to.at[0]}`,
    time: new Date(departAt).toISOString(),
    numItineraries: "4",
  });
  const url = `https://api.transitous.org/api/v5/plan?${params}`;
  let body: { itineraries?: Itinerary[] };
  try {
    body = await getJson(url, {}, 20_000);
  } catch {
    // It refuses quick repeats, so ask once more after a pause.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    body = await getJson(url, {}, 20_000);
  }
  return bestJourney(body.itineraries ?? [], from.name, to.name);
}

/** The middle of a city, by name, near a point already known to be in it. */
export async function cityCentre(
  city: string,
  near: LngLat,
): Promise<LngLat | null> {
  const params = new URLSearchParams({ name: city, count: "10" });
  const body = await getJson<{
    results?: { latitude: number; longitude: number; population?: number }[];
  }>(`https://geocoding-api.open-meteo.com/v1/search?${params}`);
  const [found] = (body.results ?? [])
    .map((r) => ({
      at: [r.longitude, r.latitude] as LngLat,
      people: r.population ?? 0,
    }))
    .filter(({ at }) => metresBetween(at, near) < 60_000)
    .sort((a, b) => b.people - a.people);
  return found?.at ?? null;
}

export interface FootRoute {
  line: LngLat[];
  /** One per pair of neighbouring points. */
  legs: { metres: number; minutes: number }[];
}

export async function footRoute(points: LngLat[]): Promise<FootRoute> {
  const path = points.map((p) => p.join(",")).join(";");
  const body = await getJson<{
    routes?: {
      geometry: { coordinates: LngLat[] };
      legs: { distance: number; duration: number }[];
    }[];
  }>(
    `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${path}?overview=simplified&geometries=geojson`,
  );
  const route = body.routes?.[0];
  if (!route) throw new Error("No walking route");
  return {
    line: route.geometry.coordinates.slice(0, 800),
    legs: route.legs.map((leg) => ({
      metres: Math.round(leg.distance),
      minutes: Math.max(1, Math.round(leg.duration / 60)),
    })),
  };
}

/** Every country with both a purchasing power figure and an exchange rate. */
export async function readEconomies(): Promise<Economy[]> {
  const [bank, rates] = await Promise.all([
    getJson<
      [
        unknown,
        (
          | {
              country: { id: string; value: string };
              date: string;
              value: number | null;
            }[]
          | null
        ),
      ]
    >(
      "https://api.worldbank.org/v2/country/all/indicator/PA.NUS.PRVT.PP?format=json&mrnev=1&per_page=400",
      {},
      25_000,
    ),
    getJson<{ rates?: Record<string, number> }>(
      "https://open.er-api.com/v6/latest/USD",
    ),
  ]);
  return (bank[1] ?? [])
    .flatMap(({ country, date, value }): Economy[] => {
      const currency = CURRENCIES[country.id];
      const rate = rates.rates?.[currency];
      if (!currency || !rate || !value) return [];
      const economy = {
        code: country.id,
        name: country.value,
        currency,
        ppp: value,
        year: date,
        rate,
      };
      // A level outside this range means the currency changed since the survey.
      const level = value / rate;
      return level > 0.1 && level < 1.7 && Number(date) >= 2022
        ? [economy]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
