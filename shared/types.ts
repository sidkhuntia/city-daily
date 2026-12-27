/**
 * Shared data contracts between the Convex backend, the web client and the
 * content files. Change these only in coordination: every workstream reads them.
 */

export type Chapter = "today" | "getting-around" | "stay" | "eat" | "living";

/** A stop on a neighbourhood walk, which plays like a chapter. */
export type StopChapter = `stop:${number}`;
export type ChapterId = Chapter | StopChapter;

export const CHAPTERS: readonly { id: Chapter; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "getting-around", label: "Getting around" },
  { id: "stay", label: "Where to stay" },
  { id: "eat", label: "Eat" },
  { id: "living", label: "Living here" },
];

export type PinKind =
  | "station"
  | "neighbourhood"
  | "food"
  | "event"
  | "news"
  | "landmark"
  | "grocery"
  | "cafe"
  | "pharmacy"
  | "park";

export type LngLat = [number, number];

export interface MediaAsset {
  key: string;
  /** Path served by the frontend host, e.g. /media/edinburgh/waverley.webp */
  src: string;
  /** Smaller rendition for phones and thumbnails. */
  srcSmall: string;
  width: number;
  height: number;
  alt: string;
  author: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  /** e.g. "Cropped and resized". Required by CC licences. */
  modifications: string;
  /** CSS object-position for crops. */
  focal?: string;
}

export interface SourceRef {
  title: string;
  url: string;
  publisher: string;
  /** ISO date (YYYY-MM-DD) the source was published, when the source says. */
  publishedAt?: string;
  /** ISO date-time we last read it. */
  retrievedAt?: string;
}

export interface Pin {
  key: string;
  name: string;
  kind: PinKind;
  /** [longitude, latitude] */
  coordinates: LngLat;
  description: string;
  mediaKey?: string;
  source: SourceRef;
  /** Where the coordinate came from (OSM element or geocoder URL). */
  coordinateSource: string;
}

export interface Card {
  key: string;
  chapter: Chapter;
  title: string;
  /** Why it matters. */
  summary: string;
  /** The verified line the host speaks for this card. */
  narration: string;
  pinKey?: string;
  mediaKey?: string;
  source: SourceRef;
  order: number;
}

export interface Route {
  key: string;
  name: string;
  kind: "tram" | "metro" | "procession" | "walk";
  coordinates: LngLat[];
  source: SourceRef;
}

export interface Story {
  key: string;
  headline: string;
  /** Short spoken-style summary, written independently of the publisher. */
  summary: string;
  source: SourceRef;
  /** ISO dates in the city's timezone. */
  eventStart?: string;
  eventEnd?: string;
  pinKey?: string;
  /** A permanent recommendation this story changes. */
  affectsPinKey?: string;
  impact?: string;
}

export interface Word {
  text: string;
  /** Milliseconds from the start of the track. */
  startMs: number;
  endMs: number;
}

export interface Camera {
  zoom?: number;
  pitch?: number;
  bearing?: number;
}

export interface Segment {
  id: string;
  chapter: ChapterId;
  speaker: "host" | "local";
  text: string;
  startMs: number;
  endMs: number;
  words: Word[];
  pinKey?: string;
  mediaKey?: string;
  routeKey?: string;
  camera?: Camera;
  storyKey?: string;
  clipKey?: string;
  sources: SourceRef[];
}

export type TrackMode = "discover" | "today" | "visit" | "move";

export interface Track {
  mode: TrackMode;
  audioUrl: string;
  durationMs: number;
  segments: Segment[];
}

export interface PronunciationClip {
  key: string;
  /** The place name this recording demonstrates. */
  place: string;
  /** e.g. "Scottish", "Southern English" or "Welsh". */
  accent: string;
  audioUrl: string;
  durationMs: number;
  transcript: string;
  /** Word timings relative to the start of the clip. */
  words: Word[];
  /** The part of the clip that says the place name. */
  nameStartMs: number;
  nameEndMs: number;
  pinKey?: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  attribution: string;
}

export interface WeatherDay {
  date: string;
  code: number;
  highC: number;
  lowC: number;
  precipitationChance: number;
}

export interface Weather {
  temperatureC: number;
  code: number;
  highC: number;
  lowC: number;
  precipitationChance: number;
  retrievedAt: string;
  days: WeatherDay[];
}

export interface City {
  slug: string;
  name: string;
  country: string;
  /** IANA timezone. */
  timezone: string;
  center: LngLat;
  zoom: number;
  heroMediaKey: string;
  order: number;
}

export interface EditionMeta {
  id: string;
  /** YYYY-MM-DD in the city's timezone. */
  localDate: string;
  /** Epoch ms. */
  publishedAt: number;
  /** One line about today's lead story, for the home tile. */
  teaser: string;
}

/** Result of `api.public.home`: one entry per city with a playable edition. */
export interface HomeCity {
  city: City;
  hero: MediaAsset;
  weather: Weather | null;
  edition: EditionMeta & {
    tracks: Pick<Track, "mode" | "audioUrl" | "durationMs">[];
  };
}

/** Result of `api.public.city`. Everything needed to play a city. */
export interface CityBundle {
  city: City;
  edition: EditionMeta & { tracks: Track[] };
  pins: Pin[];
  cards: Card[];
  stories: Story[];
  routes: Route[];
  media: Record<string, MediaAsset>;
  clips: PronunciationClip[];
  weather: Weather | null;
}
