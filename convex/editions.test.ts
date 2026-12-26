// @vitest-environment edge-runtime
/** The publication gate and what visitors can see. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { StoryDoc, TrackDoc } from "./schema";
import { DATE, NOW, SLUG, seedCity, story } from "./test.fixtures";
import { setup, type Harness } from "./test.setup";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const SOURCE = { title: "t", url: "https://example.org/a", publisher: "p" };

/** A minimal valid pair of tracks whose one story line says `text`. */
async function tracks(
  t: Harness,
  text = "Trams will finish at Old Square from Tuesday the 29th.",
): Promise<TrackDoc[]> {
  const make = async (mode: "discover" | "today"): Promise<TrackDoc> => ({
    mode,
    audioStorageId: await t.run(
      async (ctx) => await ctx.storage.store(new Blob([mode])),
    ),
    durationMs: 40_000,
    segments: [
      {
        id: `${mode}-1`,
        chapter: "today",
        speaker: "host",
        text,
        startMs: 200,
        endMs: 5000,
        words: [{ text: "Trams", startMs: 250, endMs: 600 }],
        pinKey: "square",
        storyKey: story.key,
        sources: [SOURCE],
      },
    ],
  });
  return [await make("discover"), await make("today")];
}

async function publish(
  t: Harness,
  overrides: {
    localDate?: string;
    origin?: "curated" | "generated";
    tracks?: TrackDoc[];
    stories?: StoryDoc[];
  } = {},
) {
  const localDate = overrides.localDate ?? DATE;
  await t.mutation(internal.editions.saveStories, {
    citySlug: SLUG,
    localDate,
    stories: overrides.stories ?? [story],
  });
  return await t.mutation(internal.editions.publish, {
    citySlug: SLUG,
    localDate,
    origin: overrides.origin ?? "generated",
    teaser: `Edition for ${localDate}`,
    tracks: overrides.tracks ?? (await tracks(t)),
  });
}

const liveTeaser = async (t: Harness) =>
  (await t.query(api.public.city, { slug: SLUG }))?.edition.teaser;

const fileExists = (t: Harness, track: TrackDoc) =>
  t.run(
    async (ctx) =>
      (await ctx.db.system.get("_storage", track.audioStorageId)) !== null,
  );

describe("publish", () => {
  test("publishes a valid edition and snapshots its stories", async () => {
    const t = setup();
    await seedCity(t);
    const result = await publish(t);
    expect(result).toMatchObject({ status: "published", problems: [] });

    // Later gathering for the same date does not alter the live edition.
    await t.mutation(internal.editions.saveStories, {
      citySlug: SLUG,
      localDate: DATE,
      stories: [{ ...story, headline: "Rewritten" }],
    });
    const bundle = await t.query(api.public.city, { slug: SLUG });
    expect(bundle!.stories[0].headline).toBe(story.headline);
    expect(bundle!.edition.tracks[0].audioUrl).toBeTruthy();
  });

  test("an invalid edition never replaces the last good one", async () => {
    const t = setup();
    await seedCity(t);
    await publish(t);

    const bad = await tracks(t, "Trams will stop on Friday the 9th.");
    const result = await publish(t, { tracks: bad });
    expect(result.status).toBe("rejected");
    expect(result.problems.join()).toContain("weekday:friday");
    expect(await liveTeaser(t)).toBe(`Edition for ${DATE}`);
    expect(await fileExists(t, bad[0])).toBe(false);

    const rejected = await t.run(
      async (ctx) => await ctx.db.get("editions", result.editionId!),
    );
    expect(rejected).toMatchObject({ status: "rejected", tracks: [] });
  });

  test("rejects a story that has already ended", async () => {
    const t = setup();
    await seedCity(t);
    const result = await publish(t, {
      stories: [{ ...story, eventStart: "2026-12-20", eventEnd: "2026-12-27" }],
    });
    expect(result.status).toBe("rejected");
    expect(result.problems.join()).toContain("ended on 2026-12-27");
    expect(await t.query(api.public.city, { slug: SLUG })).toBeNull();
  });

  test("'today' is the date in the city, not in UTC", async () => {
    const t = setup();
    await seedCity(t);
    const ending = [{ ...story, eventStart: DATE, eventEnd: DATE }];
    const run = async () =>
      await publish(t, {
        stories: ending,
        tracks: await tracks(t, "Trams finish at Old Square."),
      });
    // 23:30 UTC on the 28th is still the 28th in London in December.
    vi.setSystemTime(Date.parse("2026-12-28T23:30:00Z"));
    expect((await run()).status).toBe("published");
    vi.setSystemTime(Date.parse("2026-12-29T00:30:00Z"));
    expect((await run()).problems.join()).toContain("ended on 2026-12-28");
  });

  test("does not let older or curated content replace newer news", async () => {
    const t = setup();
    await seedCity(t);
    await publish(t);
    expect((await publish(t, { origin: "curated" })).status).toBe("skipped");
    expect((await publish(t, { localDate: "2026-12-27" })).status).toBe(
      "skipped",
    );
    expect(await liveTeaser(t)).toBe(`Edition for ${DATE}`);
  });

  test("keeps audio for two superseded editions only", async () => {
    const t = setup();
    await seedCity(t);
    const published: TrackDoc[][] = [];
    for (let i = 0; i < 4; i++) {
      const next = await tracks(t);
      published.push(next);
      expect((await publish(t, { tracks: next })).status).toBe("published");
      vi.advanceTimersByTime(1000);
    }
    const kept = await Promise.all(published.map((p) => fileExists(t, p[0])));
    expect(kept).toEqual([false, true, true, true]);
  });
});

describe("public queries", () => {
  test("hide cities without a published edition and internal fields", async () => {
    const t = setup();
    await seedCity(t);
    expect(await t.query(api.public.home, {})).toEqual([]);
    expect(await t.query(api.public.city, { slug: SLUG })).toBeNull();
    expect(await t.query(api.public.city, { slug: "nowhere" })).toBeNull();

    await publish(t);
    const [entry] = await t.query(api.public.home, {});
    expect(entry.hero.key).toBe("hero");
    expect(entry.hero).not.toHaveProperty("_id");
    expect(entry.city).not.toHaveProperty("voiceId");
    const bundle = await t.query(api.public.city, { slug: SLUG });
    expect(bundle!.cards.map((c) => c.key)[0]).toBe("trams");
    expect(bundle!.clips[0]).not.toHaveProperty("storageId");

    await t.run(async (ctx) => {
      const city = await ctx.db.query("cities").first();
      await ctx.db.patch("cities", city!._id, { active: false });
    });
    expect(await t.query(api.public.home, {})).toEqual([]);
    expect(await t.query(api.public.city, { slug: SLUG })).toBeNull();
  });
});

describe("seeding", () => {
  test("re-importing is idempotent and drops removed rows", async () => {
    const t = setup();
    await seedCity(t);
    await seedCity(t);
    const counts = await t.run(async (ctx) => ({
      cities: (await ctx.db.query("cities").take(10)).length,
      cards: (await ctx.db.query("cards").take(50)).length,
      clips: (await ctx.db.query("clips").take(10)).length,
      stories: (await ctx.db.query("stories").take(10)).length,
      guides: (await ctx.db.query("guides").take(10)).length,
    }));
    expect(counts).toEqual({
      cities: 1,
      cards: 6,
      clips: 1,
      stories: 1,
      guides: 1,
    });

    await t.mutation(internal.seed.removeClips, { citySlug: SLUG, keep: [] });
    const clips = await t.run(
      async (ctx) => await ctx.db.query("clips").take(10),
    );
    expect(clips).toEqual([]);
  });
});
