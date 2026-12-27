/**
 * Turns what OpenStreetMap, Wikidata and Wikivoyage say about an area into the
 * lists the app shows and the stops a walk can have. Pure, so it can be tested.
 */
import type { LngLat, PinKind, SourceRef } from "../../shared/types";
import type { Nearby, Spot, TransitLine } from "../../shared/walk";
import { overlap } from "../lib/text";
import { metresBetween, walkMinutes } from "./geo";

/** A fifteen-minute walk, more or less. */
export const REACH_M = 1000;
export const SIGHT_REACH_M = 1400;

export interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** One request for everything on the map, so the shared server is asked once. */
export function overpassQuery([lng, lat]: LngLat): string {
  const near = (metres: number) => `(around:${metres},${lat},${lng})`;
  return `[out:json][timeout:25];
(
  nwr${near(REACH_M)}[shop~"^(supermarket|convenience|greengrocer|bakery)$"][name];
  nwr${near(REACH_M)}[amenity~"^(marketplace|restaurant|cafe|pharmacy|clinic|hospital|library)$"][name];
  nwr${near(REACH_M)}[leisure=park][name];
  nwr${near(SIGHT_REACH_M)}[wikidata][name][~"^(tourism|historic|leisure|amenity|building|man_made)$"~"."];
  node(around:4000,${lat},${lng})[place~"^(suburb|neighbourhood|quarter)$"][name];
);
out center tags;
(
  nwr${near(REACH_M)}[railway~"^(station|halt|tram_stop)$"][name];
  node${near(500)}[highway=bus_stop][name];
)->.stops;
.stops out center tags;
node${near(800)}[public_transport=stop_position]->.positions;
(node.stops; node.positions;)->.all;
rel(bn.all)[type=route][route~"^(subway|light_rail|train|tram|bus|ferry)$"][ref];
out tags;`;
}

export const osmUrl = (el: Pick<OsmElement, "type" | "id">) =>
  `https://www.openstreetmap.org/${el.type}/${el.id}`;

function pointOf(el: OsmElement): LngLat | null {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  return lat === undefined || lng === undefined ? null : [lng, lat];
}

/** The name an English-speaking listener can read, when the map has one. */
export function readableName(tags: Record<string, string>): string {
  const latin = Object.keys(tags).find((k) => /^name:.*-Latn$/.test(k));
  return (
    tags["name:en"] ??
    tags.int_name ??
    (latin && !/[A-Za-z]/.test(tags.name ?? "") ? tags[latin] : undefined) ??
    tags.name ??
    ""
  ).trim();
}

const DAYS: Record<string, string> = {
  Mo: "Mon",
  Tu: "Tue",
  We: "Wed",
  Th: "Thu",
  Fr: "Fri",
  Sa: "Sat",
  Su: "Sun",
  PH: "holidays",
};

/** Readable, and speakable, by someone who knows only the Latin alphabet. */
export const legible = (text: string) =>
  /[A-Za-z0-9]/.test(text) && !/[\u0370-\u1dff\u2e80-\uffef]/.test(text);

/** "Mo-Sa 09:00-21:00; Su off" as people write it. Long timetables are left out. */
export function readableHours(raw: string | undefined): string | undefined {
  if (!raw || raw.length > 90) return undefined;
  if (raw.trim() === "24/7") return "Open all day, every day";
  return raw
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DAYS[d])
    .replace(/\boff\b/g, "closed")
    .replace(/\s*;\s*/g, ", ")
    .replace(/,(?=\S)/g, ", ")
    .trim();
}

const sentence = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1).replace(/_/g, " ");

const CUISINES: Record<string, string> = {
  coffee_shop: "Coffee shop",
  regional: "Local food",
  local: "Local food",
};

function describe(tags: Record<string, string>): {
  what: string;
  kind: PinKind;
} | null {
  switch (tags.shop) {
    case "supermarket":
      return { what: "Supermarket", kind: "grocery" };
    case "convenience":
      return { what: "Convenience shop", kind: "grocery" };
    case "greengrocer":
      return { what: "Greengrocer", kind: "grocery" };
    case "bakery":
      return { what: "Bakery", kind: "grocery" };
  }
  const cuisine = tags.cuisine?.split(/[;,]/)[0].trim();
  switch (tags.amenity) {
    case "marketplace":
      return { what: "Market", kind: "grocery" };
    case "restaurant":
      return {
        what: !cuisine
          ? "Restaurant"
          : (CUISINES[cuisine] ?? `${sentence(cuisine)} restaurant`),
        kind: "food",
      };
    case "cafe":
      return { what: "Café", kind: "cafe" };
    case "pharmacy":
      return { what: "Pharmacy", kind: "pharmacy" };
    case "clinic":
      return { what: "Clinic", kind: "pharmacy" };
    case "hospital":
      return { what: "Hospital", kind: "pharmacy" };
    case "library":
      return { what: "Library", kind: "landmark" };
  }
  if (tags.leisure === "park") return { what: "Park", kind: "park" };
  if (tags.railway === "tram_stop")
    return { what: "Tram stop", kind: "station" };
  if (tags.railway) {
    const metro = tags.station === "subway" || tags.subway === "yes";
    return {
      what: metro ? "Metro station" : "Railway station",
      kind: "station",
    };
  }
  if (tags.highway === "bus_stop") return { what: "Bus stop", kind: "station" };
  return null;
}

const LINE_MODES: Record<string, TransitLine["mode"]> = {
  subway: "metro",
  light_rail: "metro",
  train: "train",
  tram: "tram",
  bus: "bus",
  ferry: "ferry",
};
const MODE_ORDER: TransitLine["mode"][] = [
  "metro",
  "train",
  "tram",
  "ferry",
  "bus",
];

export interface SightCandidate extends Spot {
  wikidata: string;
  /** The map gives an English name. */
  english?: boolean;
}

export interface Survey {
  nearby: Omit<Nearby, "sights">;
  /** Everything with a Wikidata entry; ranked once its fame is known. */
  candidates: SightCandidate[];
}

/** Not places to stand and look at, however well documented. */
const DULL_AMENITY =
  /^(school|kindergarten|university|college|research_institute|embassy|clinic|hospital|doctors|pharmacy|bank|parking|fuel|police|post_office|courthouse|prison|social_facility)$/;
const DULL_BUILDING =
  /^(office|commercial|apartments|residential|school|hospital)$/;
const DULL_DESCRIPTION =
  /\b(research|laborator(?:y|ies)|agency|headquarters|company|manufacturer|institute|ministry|railway station|metro station|bus station|school|hospital|hotel|charity|charities|charitable)\b/i;

const TEMPLES: Record<string, string> = {
  christian: "Church",
  muslim: "Mosque",
  jewish: "Synagogue",
  buddhist: "Temple",
  hindu: "Temple",
  shinto: "Shrine",
  sikh: "Gurdwara",
};

function sightLabel(tags: Record<string, string>): string {
  if (tags.amenity === "place_of_worship") {
    if (/^(cathedral|chapel|basilica|monastery)$/.test(tags.building ?? "")) {
      return sentence(tags.building);
    }
    return TEMPLES[tags.religion] ?? "Place of worship";
  }
  const { tourism, historic, amenity, leisure, man_made, building } = tags;
  if (tourism && !/^(yes|attraction|hotel|hostel)$/.test(tourism)) {
    return sentence(tourism);
  }
  if (amenity) return sentence(amenity);
  if (historic && historic !== "yes") return sentence(historic);
  if (leisure) return sentence(leisure);
  if (building && building !== "yes") return sentence(building);
  if (man_made) return sentence(man_made);
  return "Landmark";
}

/** Sorted by distance, one entry per name. */
function nearest(spots: Spot[], limit: number): Spot[] {
  const seen = new Set<string>();
  return [...spots]
    .sort((a, b) => a.minutes - b.minutes)
    .filter((spot) => {
      const name = spot.name.toLowerCase();
      if (seen.has(name)) return false;
      seen.add(name);
      return true;
    })
    .slice(0, limit);
}

export function readSurvey(
  elements: OsmElement[],
  center: LngLat,
  areaKey: string,
  retrievedAt: string,
): Survey {
  const spots: Spot[] = [];
  const candidates: SightCandidate[] = [];
  const areas: Nearby["areas"] = [];
  const lines = new Map<string, TransitLine>();
  const seen = new Set<string>();

  for (const el of elements) {
    const tags = el.tags ?? {};
    const key = `${el.type[0]}${el.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (tags.type === "route" && tags.ref) {
      const mode = LINE_MODES[tags.route];
      if (mode && legible(tags.ref))
        lines.set(`${mode}:${tags.ref}`, { mode, name: tags.ref });
      continue;
    }
    const coordinates = pointOf(el);
    const name = readableName(tags);
    if (!coordinates || !name || tags.disused === "yes") continue;
    const minutes = walkMinutes(center, coordinates);

    if (tags.place) {
      if (
        key !== areaKey &&
        legible(name) &&
        !/\d$/.test(name) &&
        metresBetween(center, coordinates) > 350
      ) {
        areas.push({ key, name, minutes });
      }
      continue;
    }
    const source: SourceRef = {
      title: name,
      url: osmUrl(el),
      publisher: "OpenStreetMap",
      retrievedAt,
    };
    const hours = readableHours(tags.opening_hours);
    const website = tags.website ?? tags["contact:website"];
    const base = {
      key,
      name,
      coordinates,
      minutes,
      source,
      ...(hours ? { hours } : {}),
      ...(website && /^https?:\/\//.test(website) ? { website } : {}),
    };
    const known = describe(tags);
    if (known && metresBetween(center, coordinates) <= REACH_M) {
      spots.push({ ...base, ...known });
    }
    if (
      tags.wikidata &&
      /^Q\d+$/.test(tags.wikidata) &&
      !tags.railway &&
      !tags.shop &&
      !DULL_AMENITY.test(tags.amenity ?? "") &&
      !DULL_BUILDING.test(tags.building ?? "") &&
      !tags.office &&
      !/station/.test(`${tags.building} ${tags.public_transport}`) &&
      !/^(hotel|hostel|apartment|guest_house|information)$/.test(
        tags.tourism ?? "",
      )
    ) {
      candidates.push({
        ...base,
        what: sightLabel(tags),
        kind: tags.leisure === "park" ? "park" : "landmark",
        wikidata: tags.wikidata,
        ...(tags["name:en"] ? { english: true } : {}),
      });
    }
  }

  const of = (...whats: string[]) =>
    spots.filter((s) => whats.includes(s.what));
  const kind = (k: PinKind) => spots.filter((s) => s.kind === k);
  const markets = nearest(of("Market"), 4);
  return {
    candidates,
    nearby: {
      food: nearest([...kind("food"), ...kind("cafe")], 24),
      groceries: [
        ...nearest(of("Supermarket"), 8),
        ...markets,
        ...nearest(of("Greengrocer", "Bakery"), 6),
        ...nearest(of("Convenience shop"), 4),
      ],
      services: [
        ...nearest(of("Pharmacy"), 4),
        ...nearest(of("Clinic", "Hospital"), 3),
        ...nearest(of("Park"), 5),
        ...nearest(of("Library"), 2),
      ],
      stops: [
        ...nearest(of("Metro station", "Railway station", "Tram stop"), 8),
        ...nearest(of("Bus stop"), 6),
      ],
      lines: [...lines.values()]
        .sort(
          (a, b) =>
            MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode) ||
            a.name.localeCompare(b.name, "en", { numeric: true }),
        )
        .slice(0, 40),
      counts: {
        supermarkets: of("Supermarket").length,
        otherGroceries: kind("grocery").length - of("Supermarket").length,
        restaurants: kind("food").length,
        cafes: kind("cafe").length,
        pharmacies: of("Pharmacy").length,
        parks: of("Park").length,
      },
      areas: areas.sort((a, b) => a.minutes - b.minutes).slice(0, 10),
    },
  };
}

export interface Listing {
  type: "see" | "do" | "eat" | "drink" | "buy";
  name: string;
  coordinates: LngLat | null;
  content: string;
  price?: string;
  hours?: string;
  source: SourceRef;
}

/** Guidebook prices are templates, such as {{EUR|5}}. */
const MONEY_SIGNS: Record<string, string> = {
  EUR: "€",
  GBP: "£",
  USD: "US$",
  JPY: "¥",
  INR: "₹",
};

/** Wikitext to plain words. */
export function plainText(wikitext: string): string {
  return wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\S+\s*([^\]]*)\]/g, "$1")
    .replace(
      /\{\{\s*([A-Z]{3})\s*\|\s*([^{}|]+)[^{}]*\}\}/g,
      (_, code: string, amount: string) =>
        `${MONEY_SIGNS[code] ?? `${code} `}${amount.trim()}`,
    )
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/'{2,}/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The body of every {{see|...}}-style template, minding nested braces. */
export function readListings(wikitext: string, page: SourceRef): Listing[] {
  const found: Listing[] = [];
  const opener = /\{\{\s*(see|do|eat|drink|buy)\s*(?=\|)/gi;
  for (
    let match = opener.exec(wikitext);
    match;
    match = opener.exec(wikitext)
  ) {
    let depth = 2;
    let end = opener.lastIndex;
    for (; end < wikitext.length && depth > 0; end++) {
      if (wikitext[end] === "{") depth++;
      else if (wikitext[end] === "}") depth--;
    }
    const body = wikitext.slice(opener.lastIndex, end - 2);
    const fields: Record<string, string> = {};
    // A pipe inside a link or nested template is not a separator.
    for (const part of body.split(/\|(?![^[]*\]\])(?![^{]*\}\})/)) {
      const at = part.indexOf("=");
      if (at > 0) fields[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    }
    const name = plainText(fields.name ?? "");
    const lat = Number(fields.lat || Number.NaN);
    const lng = Number(fields.long || Number.NaN);
    if (!name) continue;
    const price = plainText(fields.price ?? "");
    const hours = plainText(fields.hours ?? "");
    found.push({
      type: match[1].toLowerCase() as Listing["type"],
      name,
      coordinates:
        Number.isFinite(lat) && Number.isFinite(lng) ? [lng, lat] : null,
      content: plainText(fields.content ?? ""),
      ...(price && price.length <= 60 ? { price } : {}),
      ...(hours && hours.length <= 90 ? { hours } : {}),
      source: page,
    });
  }
  return found;
}

const samePlace = (
  a: { name: string; coordinates: LngLat | null },
  b: { name: string; coordinates: LngLat },
) => {
  const apart = a.coordinates ? metresBetween(a.coordinates, b.coordinates) : 0;
  return (
    (apart < 350 && overlap(a.name, b.name) >= 0.8) ||
    (a.coordinates !== null && apart < 40 && overlap(a.name, b.name) >= 0.5)
  );
};

export interface Fame {
  /** Title of the English Wikipedia article, if there is one. */
  article?: string;
  /** Wikipedias that cover it: a steadier measure than page views. */
  languages: number;
  description?: string;
}

/** Best sights first: well known, near the middle, and with something to say. */
export function rankSights(
  candidates: SightCandidate[],
  fame: Map<string, Fame>,
  listings: Listing[],
  center: LngLat,
): Spot[] {
  const sights = listings.filter(
    (l) =>
      (l.type === "see" || l.type === "do") &&
      l.coordinates &&
      l.content.length >= 60 &&
      metresBetween(center, l.coordinates) <= SIGHT_REACH_M,
  );
  const used = new Set<Listing>();
  const worthSeeing = candidates.filter(
    (c) => !DULL_DESCRIPTION.test(fame.get(c.wikidata)?.description ?? ""),
  );
  const scored = worthSeeing.map((spot) => {
    const known = fame.get(spot.wikidata);
    const listing = sights.find((l) => samePlace(l, spot));
    if (listing) used.add(listing);
    const { wikidata: _wikidata, english, ...rest } = spot;
    // The article's title is the name English speakers use for it.
    if (!english && known?.article) {
      rest.name = known.article.replace(/\s*(\(.*\)|, [^,]+)$/, "");
    }
    const note = listing?.content || known?.description;
    return {
      spot: {
        ...rest,
        ...(listing ? { source: listing.source } : {}),
        ...(note ? { note } : {}),
        ...(listing?.price ? { price: listing.price } : {}),
        ...(known?.article ? { article: known.article } : {}),
      },
      score:
        Math.log2(1 + (known?.languages ?? 0)) +
        (known?.article ? 2 : 0) +
        (listing ? 2 : 0) -
        metresBetween(center, spot.coordinates) / 350,
    };
  });
  for (const listing of sights) {
    if (used.has(listing)) continue;
    scored.push({
      spot: {
        key: `v${Math.round(listing.coordinates![0] * 1e5)}_${Math.round(listing.coordinates![1] * 1e5)}`,
        name: listing.name,
        kind: "landmark",
        what: listing.type === "see" ? "Sight" : "Things to do",
        coordinates: listing.coordinates!,
        minutes: walkMinutes(center, listing.coordinates!),
        note: listing.content,
        ...(listing.price ? { price: listing.price } : {}),
        ...(listing.hours ? { hours: listing.hours } : {}),
        source: listing.source,
      },
      score: 2.5 - metresBetween(center, listing.coordinates!) / 700,
    });
  }
  const kept: Spot[] = [];
  for (const { spot } of scored.sort((a, b) => b.score - a.score)) {
    const twin = kept.some(
      (k) =>
        k.name.toLowerCase() === spot.name.toLowerCase() ||
        (k.article !== undefined && k.article === spot.article) ||
        (metresBetween(k.coordinates, spot.coordinates) < 60 &&
          overlap(k.name, spot.name) >= 0.5),
    );
    if (!twin) kept.push(spot);
    if (kept.length === 16) break;
  }
  return kept;
}

/** Restaurants a guidebook editor chose, ahead of whatever is closest. */
export function rankFood(
  nearby: Spot[],
  listings: Listing[],
  center: LngLat,
): Spot[] {
  const picks = listings.filter(
    (l) =>
      (l.type === "eat" || l.type === "drink") &&
      l.coordinates &&
      l.content.length >= 25 &&
      metresBetween(center, l.coordinates) <= REACH_M * 1.2,
  );
  const chosen = picks.map((listing): Spot => {
    const onMap = nearby.find((spot) => samePlace(listing, spot));
    const hours = onMap?.hours ?? listing.hours;
    return {
      key:
        onMap?.key ??
        `v${Math.round(listing.coordinates![0] * 1e5)}_${Math.round(listing.coordinates![1] * 1e5)}`,
      name: listing.name,
      kind: onMap?.kind ?? "food",
      what:
        onMap?.what ?? (listing.type === "eat" ? "Restaurant" : "Bar or café"),
      coordinates: listing.coordinates!,
      minutes: walkMinutes(center, listing.coordinates!),
      note: listing.content.slice(0, 400),
      ...(listing.price ? { price: listing.price } : {}),
      ...(hours ? { hours } : {}),
      ...(onMap?.website ? { website: onMap.website } : {}),
      source: listing.source,
    };
  });
  const keys = new Set(chosen.map((s) => s.key));
  const unique = chosen
    .filter(
      (s, i) =>
        chosen.findIndex((o) => o.key === s.key || o.name === s.name) === i,
    )
    .sort((a, b) => a.minutes - b.minutes)
    .slice(0, 12);
  return [...unique, ...nearby.filter((s) => !keys.has(s.key))].slice(0, 22);
}

const MAX_SIGHTS = 6;
/** Beyond this a stop makes the walk a march. */
const STOP_MINUTES = 17;
const FAR_STOP_MINUTES = 23;

/**
 * Where a visitor's walk goes: the best sights there is something to say
 * about, then somewhere to eat. Quiet areas fall back on daily life.
 */
export function visitStops(
  nearby: Nearby,
  hasStory: (spot: Spot) => boolean,
): Spot[] {
  let sights: Spot[] = [];
  // Look further only where there is little close by.
  for (const limit of [STOP_MINUTES, FAR_STOP_MINUTES]) {
    const kinds = new Map<string, number>();
    sights = nearby.sights
      .filter((s) => s.minutes <= limit && legible(s.name) && hasStory(s))
      .filter((spot) => {
        // Three churches in a row is a pilgrimage, not a walk.
        const same = kinds.get(spot.what) ?? 0;
        kinds.set(spot.what, same + 1);
        return same < 2 || /^(Landmark|Sight)$/.test(spot.what);
      })
      .slice(0, MAX_SIGHTS);
    if (sights.length >= 4) break;
  }
  const table = nearby.food.find((s) => legible(s.name) && s.note);
  const stops = table ? [...sights, table] : sights;
  if (stops.length >= 4) return stops;
  const everyday = moveStops({ ...nearby, sights: [] }).filter(
    (s) => s.kind !== "pharmacy" && !stops.some((o) => o.key === s.key),
  );
  return [...stops, ...everyday].slice(0, 6);
}

/** Where a mover's walk goes: one of each thing a week needs. */
export function moveStops(nearby: Nearby): Spot[] {
  const pick = (list: Spot[], ...whats: string[]) =>
    whats
      .map((what) =>
        list.find(
          // Some official names are a sentence long.
          (s) => s.what === what && legible(s.name) && s.name.length <= 36,
        ),
      )
      .find((s) => s !== undefined);
  const { stops, groceries, services, food, sights } = nearby;
  const chosen = [
    pick(stops, "Metro station", "Railway station", "Tram stop", "Bus stop"),
    pick(groceries, "Supermarket", "Convenience shop"),
    pick(groceries, "Market", "Greengrocer", "Bakery"),
    pick(services, "Pharmacy", "Clinic", "Hospital"),
    food.find((s) => s.kind === "cafe" && legible(s.name)),
    pick(services, "Park", "Library"),
    sights.find((s) => legible(s.name) && (s.note?.length ?? 0) >= 20),
  ]
    .filter((s) => s !== undefined)
    // A famous park is also a sight, and that entry has its story.
    .map((s) => sights.find((o) => o.key === s.key) ?? s);
  return chosen.filter(
    (s, i) =>
      chosen.findIndex((o) => o.key === s.key || o.name === s.name) === i,
  );
}
