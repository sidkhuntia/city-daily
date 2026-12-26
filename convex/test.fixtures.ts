/**
 * A small fictional city for tests, plus the two things only AssemblyAI can
 * produce (narration audio and a clip transcript), faked with tones.
 */
import { internal } from "./_generated/api";
import { speechHash } from "./audio/hash";
import { SAMPLE_RATE, bytesFromPcm, msToSamples } from "./audio/pcm";
import type { EditionScript, ScriptLineDoc, StoryDoc } from "./schema";
import type { Harness } from "./test.setup";

export const SLUG = "testburgh";
export const VOICE = "test-voice";
export const DATE = "2026-12-28";
export const NOW = Date.parse("2026-12-28T07:00:00Z");

const source = (name: string) => ({
  title: name,
  url: `https://example.org/${name}`,
  publisher: "Example",
});

const narration = (name: string) =>
  `${name} is a place people here go back to often, and it is an easy walk from the station.`;

const card = (
  key: string,
  chapter: "getting-around" | "stay" | "eat" | "living",
  order: number,
  pinKey?: string,
) => ({
  key,
  chapter,
  title: key,
  summary: `${key} summary`,
  narration: narration(key),
  source: source(key),
  order,
  ...(pinKey ? { pinKey } : {}),
});

export const cityContent = {
  city: {
    slug: SLUG,
    name: "Testburgh",
    country: "Scotland",
    timezone: "Europe/London",
    center: [-3.19, 55.95],
    zoom: 12,
    heroMediaKey: "hero",
    order: 1,
  },
  voiceId: VOICE,
  newsQueries: ["Testburgh news"],
  trustedSources: [{ url: "https://example.org/news", publisher: "Example" }],
  guidePages: [],
  media: [
    {
      key: "hero",
      src: "/media/testburgh/hero.webp",
      srcSmall: "/media/testburgh/hero-s.webp",
      width: 1600,
      height: 900,
      alt: "A street",
      author: "A. Author",
      sourceUrl: "https://example.org/hero",
      license: "CC0",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
      modifications: "Resized",
    },
  ],
  pins: [
    {
      key: "station",
      name: "Central Station",
      kind: "station" as const,
      coordinates: [-3.19, 55.95],
      description: "The main station",
      mediaKey: "hero",
      source: source("station"),
      coordinateSource: "https://www.openstreetmap.org/node/1",
    },
    {
      key: "square",
      name: "Old Square",
      kind: "landmark" as const,
      coordinates: [-3.2, 55.95],
      description: "A square",
      source: source("square"),
      coordinateSource: "https://www.openstreetmap.org/node/2",
    },
  ],
  cards: [
    card("trams", "getting-around", 1, "station"),
    card("oldtown", "stay", 2, "square"),
    card("westend", "stay", 3),
    card("soup", "eat", 4),
    card("bakery", "eat", 5),
    card("rent", "living", 6),
  ],
  routes: [],
  storiesDate: DATE,
  stories: [] as StoryDoc[],
};

export const story: StoryDoc = {
  key: "trams-stop-early",
  headline: "Trams stop early at Old Square",
  summary: "Trams will finish at Old Square during the street festival.",
  source: {
    ...source("trams-story"),
    publishedAt: "2026-12-27",
  },
  sourceExcerpt: "Trams will terminate at Old Square from 29 December.",
  eventStart: "2026-12-29",
  eventEnd: "2026-12-31",
  affectsPinKey: "square",
  impact: "Catch your tram at Old Square.",
};

const host = (
  chapter: ScriptLineDoc["chapter"],
  text: string,
  extra: Partial<ScriptLineDoc> = {},
): ScriptLineDoc => ({ chapter, speaker: "host", text, ...extra });

const opening = host("today", "Welcome to Testburgh. You picked a good week.");
const news = host(
  "today",
  "From Tuesday the 29th, trams will finish at Old Square for the festival.",
  { storyKey: story.key, pinKey: "square" },
);
const closing = host("today", "Enjoy your time here, and travel well today.");

export const script: EditionScript = {
  teaser: "Trams stop early this week",
  discover: [
    opening,
    news,
    host("getting-around", "", { cardKey: "trams" }),
    {
      chapter: "getting-around",
      speaker: "local",
      text: "",
      clipKey: "station-name",
    },
    host("stay", "", { cardKey: "oldtown" }),
    host("eat", "", { cardKey: "soup" }),
    host("living", "", { cardKey: "rent" }),
    closing,
  ],
  today: [opening, news, closing],
};

const WORD_MS = 400;

function tones(text: string, amplitude: number) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const pcm = new Int16Array(msToSamples(tokens.length * WORD_MS + 200));
  const words = tokens.map((token, i) => {
    const startMs = 100 + i * WORD_MS;
    const endMs = startMs + 300;
    for (let s = msToSamples(startMs); s < msToSamples(endMs); s++) {
      pcm[s] = Math.round(
        amplitude * Math.sin((2 * Math.PI * 220 * s) / SAMPLE_RATE),
      );
    }
    return { text: token, startMs, endMs };
  });
  return { pcm, words, durationMs: tokens.length * WORD_MS + 200 };
}

export function wav(pcm: Int16Array): Uint8Array<ArrayBuffer> {
  const data = bytesFromPcm(pcm);
  const out = new Uint8Array(44 + data.length);
  const view = new DataView(out.buffer);
  const ascii = (at: number, text: string) =>
    [...text].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + data.length, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}

/** Imports the fixture city with a recording that is already transcribed. */
export async function seedCity(t: Harness) {
  await t.mutation(internal.seed.importCity, {
    ...cityContent,
    stories: [story],
  });
  const clip = tones("Central Station", 9000);
  const storageId = await t.run(
    async (ctx) => await ctx.storage.store(new Blob([wav(clip.pcm)])),
  );
  await t.mutation(internal.seed.importClip, {
    citySlug: SLUG,
    clip: {
      key: "station-name",
      place: "Central Station",
      accent: "Scottish",
      fileHash: "abc",
      datasetTranscript: "Central Station",
      pinKey: "station",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      sourceUrl: "https://example.org/dataset",
      attribution: "Example dataset",
    },
    storageId,
  });
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query("clips")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", SLUG))
      .first();
    await ctx.db.patch("clips", row!._id, {
      transcript: "Central Station",
      words: clip.words,
      durationMs: clip.durationMs,
      nameStartMs: 40,
      nameEndMs: clip.durationMs,
      transcriptId: "test-transcript",
    });
  });
}

/** Fills the narration cache for every host line, as AssemblyAI would. */
export async function cacheNarration(t: Harness) {
  const texts = new Set([
    ...[...script.discover, ...script.today].map((line) => line.text),
    ...cityContent.cards.map((c) => c.narration),
  ]);
  texts.delete("");
  for (const text of texts) {
    const spoken = tones(text, 4000);
    const storageId = await t.run(
      async (ctx) =>
        await ctx.storage.store(
          new Blob([new Uint8Array(bytesFromPcm(spoken.pcm))]),
        ),
    );
    await t.mutation(internal.audio.speechCache.save, {
      hash: await speechHash(VOICE, text),
      voiceId: VOICE,
      text,
      storageId,
      sampleRate: SAMPLE_RATE,
      durationMs: spoken.durationMs,
      words: spoken.words,
      provider: "test",
    });
  }
}
