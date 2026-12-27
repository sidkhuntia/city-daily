import { defineSchema, defineTable } from "convex/server";
import { v, type Infer } from "convex/values";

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

export const scriptLine = v.object({
  chapter,
  speaker: v.union(v.literal("host"), v.literal("local")),
  text: v.string(),
  cardKey: v.optional(v.string()),
  pinKey: v.optional(v.string()),
  mediaKey: v.optional(v.string()),
  routeKey: v.optional(v.string()),
  storyKey: v.optional(v.string()),
  clipKey: v.optional(v.string()),
  camera: v.optional(camera),
  /** Built from the forecast, so the weather service is its source. */
  weather: v.optional(v.boolean()),
});

/** Both spoken scripts of one edition, before any audio exists. */
export const editionScript = v.object({
  teaser: v.string(),
  discover: v.array(scriptLine),
  today: v.array(scriptLine),
});

export const storyFields = {
  key: v.string(),
  headline: v.string(),
  summary: v.string(),
  source: sourceRef,
  /** Short verbatim passage of the source that supports the summary. */
  sourceExcerpt: v.string(),
  eventStart: v.optional(v.string()),
  eventEnd: v.optional(v.string()),
  pinKey: v.optional(v.string()),
  affectsPinKey: v.optional(v.string()),
  impact: v.optional(v.string()),
};

export const story = v.object(storyFields);

export const pinKind = v.union(
  v.literal("station"),
  v.literal("neighbourhood"),
  v.literal("food"),
  v.literal("event"),
  v.literal("news"),
  v.literal("landmark"),
);

export const routeKind = v.union(
  v.literal("tram"),
  v.literal("metro"),
  v.literal("procession"),
  v.literal("walk"),
);

/** What the guide editor proposes. A person reviews it before anything is used. */
export const guidePlace = v.object({
  name: v.string(),
  why: v.string(),
  sourceUrl: v.string(),
});

export const guideDraft = v.object({
  neighbourhoods: v.array(guidePlace),
  foods: v.array(guidePlace),
  transportTip: v.union(guidePlace, v.null()),
});

export const jobType = v.union(v.literal("edition"), v.literal("curated"));

export const weatherFields = {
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
};

export type ScriptLineDoc = Infer<typeof scriptLine>;
export type EditionScript = Infer<typeof editionScript>;
export type TrackDoc = Infer<typeof track>;
export type StoryDoc = Infer<typeof story>;

export const questionStatus = v.union(
  v.literal("searching"),
  v.literal("writing"),
  v.literal("answered"),
  v.literal("failed"),
);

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
    trustedSources: v.array(
      v.object({ url: v.string(), publisher: v.string() }),
    ),
    guidePages: v.array(v.string()),
    /** The morning run leaves the hand-checked briefing on air up to this date. */
    holdUntil: v.optional(v.string()),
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
    draft: v.optional(guideDraft),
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
    kind: pinKind,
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
    kind: routeKind,
    coordinates: v.array(lngLat),
    source: sourceRef,
  }).index("by_city_and_key", ["citySlug", "key"]),

  clips: defineTable({
    citySlug: v.string(),
    key: v.string(),
    place: v.string(),
    accent: v.string(),
    storageId: v.id("_storage"),
    /** SHA-256 of the WAV, so re-seeding only uploads changed recordings. */
    fileHash: v.string(),
    durationMs: v.number(),
    /** Empty until AssemblyAI has transcribed the recording. */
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

  /** Stories selected for a city and date, before and after publication. */
  stories: defineTable({
    citySlug: v.string(),
    localDate: v.string(),
    ...storyFields,
  }).index("by_city_and_date", ["citySlug", "localDate"]),

  editions: defineTable({
    citySlug: v.string(),
    localDate: v.string(),
    status: v.union(
      v.literal("published"),
      v.literal("rejected"),
      v.literal("superseded"),
    ),
    origin: v.union(v.literal("curated"), v.literal("generated")),
    teaser: v.string(),
    publishedAt: v.optional(v.number()),
    /** Snapshot taken at publication, so later gathering cannot change it. */
    stories: v.array(story),
    /** Empty once the audio has been pruned, and for rejected editions. */
    tracks: v.array(track),
    problems: v.optional(v.array(v.string())),
  }).index("by_city_and_status", ["citySlug", "status"]),

  /** Visitors' questions and the answers, kept for a week. */
  questions: defineTable({
    /** Random id held by the browser; it is the only way to read these back. */
    sessionId: v.string(),
    /** A guide city's slug, or "place-<geocoding id>". */
    placeKey: v.string(),
    text: v.string(),
    status: questionStatus,
    answer: v.optional(v.string()),
    sources: v.optional(v.array(sourceRef)),
    pinKeys: v.optional(v.array(v.string())),
    followUps: v.optional(v.array(v.string())),
    searched: v.optional(v.boolean()),
    unchecked: v.optional(v.array(v.string())),
    speechStorageId: v.optional(v.id("_storage")),
  }).index("by_session_and_place", ["sessionId", "placeKey"]),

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
    lastUsedAt: v.number(),
  })
    .index("by_hash", ["hash"])
    .index("by_lastUsedAt", ["lastUsedAt"]),

  /** Cache of pages and news searches read through Firecrawl. */
  pages: defineTable({
    url: v.string(),
    title: v.string(),
    markdown: v.string(),
    publishedAt: v.optional(v.string()),
    retrievedAt: v.number(),
  })
    .index("by_url", ["url"])
    .index("by_retrievedAt", ["retrievedAt"]),

  weather: defineTable({
    citySlug: v.string(),
    ...weatherFields,
  }).index("by_city", ["citySlug"]),

  /** One row per city, type and local date: the idempotency key of a run. */
  jobs: defineTable({
    citySlug: v.string(),
    type: jobType,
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
    workflowId: v.optional(v.string()),
  }).index("by_city_type_date", ["citySlug", "type", "localDate"]),
});
