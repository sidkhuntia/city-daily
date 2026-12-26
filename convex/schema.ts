import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const chapter = v.union(
  v.literal("today"),
  v.literal("getting-around"),
  v.literal("stay"),
  v.literal("eat"),
  v.literal("living"),
);

export const lngLat = v.array(v.number());

export const sourceRef = v.object({
  title: v.string(),
  url: v.string(),
  publisher: v.string(),
  publishedAt: v.optional(v.string()),
  retrievedAt: v.optional(v.string()),
});

export const word = v.object({
  text: v.string(),
  startMs: v.number(),
  endMs: v.number(),
});

export const camera = v.object({
  zoom: v.optional(v.number()),
  pitch: v.optional(v.number()),
  bearing: v.optional(v.number()),
});

export const segment = v.object({
  id: v.string(),
  chapter,
  speaker: v.union(v.literal("host"), v.literal("local")),
  text: v.string(),
  startMs: v.number(),
  endMs: v.number(),
  words: v.array(word),
  pinKey: v.optional(v.string()),
  mediaKey: v.optional(v.string()),
  routeKey: v.optional(v.string()),
  camera: v.optional(camera),
  storyKey: v.optional(v.string()),
  clipKey: v.optional(v.string()),
  sources: v.array(sourceRef),
});

export const trackMode = v.union(v.literal("discover"), v.literal("today"));

export const track = v.object({
  mode: trackMode,
  audioStorageId: v.id("_storage"),
  durationMs: v.number(),
  segments: v.array(segment),
});

export default defineSchema({
  cities: defineTable({
    slug: v.string(),
    name: v.string(),
    country: v.string(),
    timezone: v.string(),
    center: lngLat,
    zoom: v.number(),
    heroMediaKey: v.string(),
    order: v.number(),
    active: v.boolean(),
    voiceId: v.string(),
    newsQueries: v.array(v.string()),
    trustedSources: v.array(v.object({ url: v.string(), publisher: v.string() })),
    guidePages: v.array(v.string()),
  })
    .index("by_slug", ["slug"])
    .index("by_active_and_order", ["active", "order"]),

  media: defineTable({
    citySlug: v.string(),
    key: v.string(),
    src: v.string(),
    srcSmall: v.string(),
    width: v.number(),
    height: v.number(),
    alt: v.string(),
    author: v.string(),
    sourceUrl: v.string(),
    license: v.string(),
    licenseUrl: v.string(),
    modifications: v.string(),
    focal: v.optional(v.string()),
  }).index("by_city_and_key", ["citySlug", "key"]),

  guides: defineTable({
    citySlug: v.string(),
    version: v.number(),
    status: v.union(v.literal("draft"), v.literal("published")),
    reviewedAt: v.number(),
  }).index("by_city_and_status", ["citySlug", "status"]),

  cards: defineTable({
    citySlug: v.string(),
    key: v.string(),
    chapter,
    title: v.string(),
    summary: v.string(),
    narration: v.string(),
    pinKey: v.optional(v.string()),
    mediaKey: v.optional(v.string()),
    source: sourceRef,
    order: v.number(),
  }).index("by_city_and_key", ["citySlug", "key"]),

  pins: defineTable({
    citySlug: v.string(),
    key: v.string(),
    name: v.string(),
    kind: v.union(
      v.literal("station"),
      v.literal("neighbourhood"),
      v.literal("food"),
      v.literal("event"),
      v.literal("news"),
      v.literal("landmark"),
    ),
    coordinates: lngLat,
    description: v.string(),
    mediaKey: v.optional(v.string()),
    source: sourceRef,
    coordinateSource: v.string(),
  }).index("by_city_and_key", ["citySlug", "key"]),

  routes: defineTable({
    citySlug: v.string(),
    key: v.string(),
    name: v.string(),
    kind: v.union(
      v.literal("tram"),
      v.literal("metro"),
      v.literal("procession"),
      v.literal("walk"),
    ),
    coordinates: v.array(lngLat),
    source: sourceRef,
  }).index("by_city_and_key", ["citySlug", "key"]),

  clips: defineTable({
    citySlug: v.string(),
    key: v.string(),
    place: v.string(),
    accent: v.string(),
    storageId: v.id("_storage"),
    durationMs: v.number(),
    transcript: v.string(),
    datasetTranscript: v.string(),
    words: v.array(word),
    nameStartMs: v.number(),
    nameEndMs: v.number(),
    pinKey: v.optional(v.string()),
    license: v.string(),
    licenseUrl: v.string(),
    sourceUrl: v.string(),
    attribution: v.string(),
    /** AssemblyAI transcript id, once the recording has been transcribed. */
    transcriptId: v.optional(v.string()),
  }).index("by_city_and_key", ["citySlug", "key"]),

  stories: defineTable({
    citySlug: v.string(),
    localDate: v.string(),
    key: v.string(),
    headline: v.string(),
    summary: v.string(),
    source: sourceRef,
    sourceExcerpt: v.string(),
    eventStart: v.optional(v.string()),
    eventEnd: v.optional(v.string()),
    pinKey: v.optional(v.string()),
    affectsPinKey: v.optional(v.string()),
    impact: v.optional(v.string()),
  }).index("by_city_and_date", ["citySlug", "localDate"]),

  editions: defineTable({
    citySlug: v.string(),
    localDate: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("published"),
      v.literal("rejected"),
      v.literal("superseded"),
    ),
    origin: v.union(v.literal("curated"), v.literal("generated")),
    teaser: v.string(),
    publishedAt: v.optional(v.number()),
    storyKeys: v.array(v.string()),
    tracks: v.array(track),
    problems: v.optional(v.array(v.string())),
  }).index("by_city_and_status", ["citySlug", "status"]),

  /** Cache of synthesised narration, so unchanged lines are never re-made. */
  speech: defineTable({
    hash: v.string(),
    voiceId: v.string(),
    text: v.string(),
    storageId: v.id("_storage"),
    sampleRate: v.number(),
    durationMs: v.number(),
    words: v.array(word),
    provider: v.string(),
  }).index("by_hash", ["hash"]),

  /** Cache of pages read through Firecrawl. */
  pages: defineTable({
    url: v.string(),
    title: v.string(),
    markdown: v.string(),
    publishedAt: v.optional(v.string()),
    retrievedAt: v.number(),
  }).index("by_url", ["url"]),

  weather: defineTable({
    citySlug: v.string(),
    temperatureC: v.number(),
    code: v.number(),
    highC: v.number(),
    lowC: v.number(),
    precipitationChance: v.number(),
    retrievedAt: v.string(),
    days: v.array(
      v.object({
        date: v.string(),
        code: v.number(),
        highC: v.number(),
        lowC: v.number(),
        precipitationChance: v.number(),
      }),
    ),
  }).index("by_city", ["citySlug"]),

  geocache: defineTable({
    query: v.string(),
    coordinates: lngLat,
    source: v.string(),
    retrievedAt: v.number(),
  }).index("by_query", ["query"]),

  jobs: defineTable({
    citySlug: v.string(),
    type: v.literal("edition"),
    localDate: v.string(),
    status: v.union(
      v.literal("queued"),
      v.literal("running"),
      v.literal("succeeded"),
      v.literal("failed"),
    ),
    step: v.string(),
    attempts: v.number(),
    error: v.optional(v.string()),
    startedAt: v.number(),
    finishedAt: v.optional(v.number()),
    editionId: v.optional(v.id("editions")),
  })
    .index("by_city_type_date", ["citySlug", "type", "localDate"])
    .index("by_status", ["status"]),
});
