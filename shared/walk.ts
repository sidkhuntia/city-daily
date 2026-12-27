/** Contracts for the narrated neighbourhood walks, shared with the web client. */
import type { LngLat, MediaAsset, PinKind, SourceRef, Track } from "./types";

/** Who the walk is for: someone visiting, or someone about to live there. */
export type WalkKind = "visit" | "move";

/** "r5400890": the OpenStreetMap element type and id of an area. */
export const AREA_KEY = /^[nwr]\d{1,15}$/;

/** Somewhere on the map, with what we know about it. */
export interface Spot {
  key: string;
  name: string;
  kind: PinKind;
  coordinates: LngLat;
  /** "Supermarket", "Portuguese restaurant", "Metro station". */
  what: string;
  /** On foot from the middle of the area. */
  minutes: number;
  hours?: string;
  website?: string;
  price?: string;
  /** What a guidebook editor or encyclopedia says about it. */
  note?: string;
  /** Title of its English Wikipedia article. */
  article?: string;
  media?: MediaAsset;
  source: SourceRef;
}

export interface TransitLine {
  mode: "metro" | "train" | "tram" | "bus" | "ferry";
  name: string;
}

export interface Nearby {
  sights: Spot[];
  food: Spot[];
  groceries: Spot[];
  /** Pharmacies, clinics, parks and other weekly needs. */
  services: Spot[];
  stops: Spot[];
  lines: TransitLine[];
  /** How many of each there are in reach, beyond the ones listed. */
  counts: {
    supermarkets: number;
    otherGroceries: number;
    restaurants: number;
    cafes: number;
    pharmacies: number;
    parks: number;
  };
  /** Other neighbourhoods close by that could be walked next. */
  areas: { key: string; name: string; minutes: number }[];
}

export interface JourneyLeg {
  mode: "walk" | TransitLine["mode"] | "other";
  line?: string;
  minutes: number;
  to?: string;
}

export interface Journey {
  from: string;
  to: string;
  minutes: number;
  legs: JourneyLeg[];
}

export interface Arrival {
  fromAirport: Journey | null;
  toCentre: Journey | null;
}

export interface Rent {
  summary: string;
  sources: SourceRef[];
}

export interface AreaView {
  key: string;
  name: string;
  /** Empty when the area is the city itself. */
  city: string;
  country: string;
  countryCode: string;
  timezone: string;
  center: LngLat;
  /** Each part is null until its search has finished. */
  nearby: Nearby | null;
  arrival: Arrival | null;
  rent: Rent | "none" | null;
}

export interface WalkStop {
  key: string;
  name: string;
  what: string;
  kind: PinKind;
  coordinates: LngLat;
  /** On foot from the stop before. 0 for the first. */
  minutesFromLast: number;
  /** The host's words at this stop. */
  text: string;
  media?: MediaAsset;
  sources: SourceRef[];
}

export type WalkStatus =
  "queued" | "surveying" | "writing" | "recording" | "ready" | "failed";

export interface WalkView {
  kind: WalkKind;
  status: WalkStatus;
  opening: string;
  closing: string;
  stops: WalkStop[];
  route: LngLat[];
  /** Metres on foot in all. */
  distance: number;
  /** Null until recorded. The text is readable before that. */
  track: Track | null;
  editionId: string;
}

export interface FeaturedArea {
  key: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
  center: LngLat;
  hero: MediaAsset | null;
  /** First stops, to say what the walk is about. */
  highlights: string[];
  walks: { kind: WalkKind; stops: number; durationMs: number }[];
}

/** One country's prices: what a basket costing 1 US dollar in America costs. */
export interface Economy {
  code: string;
  name: string;
  currency: string;
  /** Local currency per international dollar (private consumption). */
  ppp: number;
  year: string;
  /** Local currency per US dollar at the bank rate. */
  rate: number;
}

/** The income in `there` that buys what `amount` buys at `home`. */
export const sameLife = (amount: number, home: Economy, there: Economy) =>
  (amount / home.ppp) * there.ppp;

/** What `amount` becomes at the exchange rate. */
export const exchanged = (amount: number, home: Economy, there: Economy) =>
  (amount / home.rate) * there.rate;

/** Prices in the country as a share of those in the United States. */
export const priceLevel = (economy: Economy) => economy.ppp / economy.rate;

export const walkPath = (
  area: { key: string; name: string; city: string },
  kind: WalkKind = "visit",
) => {
  const pretty = `${area.name} ${area.city}`
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const slug = pretty ? `${pretty}-${area.key}` : area.key;
  return `/walk/${slug}${kind === "move" ? "/move" : ""}`;
};
