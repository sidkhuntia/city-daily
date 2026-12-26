// @vitest-environment edge-runtime
/** The whole workflow, on the real workflow and rate limiter components. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import {
  DATE,
  NOW,
  SLUG,
  cacheNarration,
  script,
  seedCity,
} from "./test.fixtures";
import { setup, type Harness } from "./test.setup";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const settle = (t: Harness) => t.finishAllScheduledFunctions(vi.runAllTimers);

async function publishCurated(t: Harness) {
  const run = await t.mutation(internal.seed.publishCurated, {
    citySlug: SLUG,
    localDate: DATE,
    script,
  });
  await settle(t);
  return await t.query(internal.jobs.status, { jobId: run.jobId! });
}

describe("edition pipeline", () => {
  test("a curated edition is narrated, assembled and published", async () => {
    const t = setup();
    await seedCity(t);
    await cacheNarration(t);

    const job = await publishCurated(t);
    expect(job).toMatchObject({ status: "succeeded", step: "publishing" });

    const bundle = await t.query(api.public.city, { slug: SLUG });
    const [discover, today] = bundle!.edition.tracks;
    expect(discover.mode).toBe("discover");
    expect(discover.durationMs).toBeGreaterThan(30_000);
    expect(today.segments).toHaveLength(3);
    expect(bundle!.stories.map((s) => s.key)).toEqual(["trams-stop-early"]);
    expect(bundle!.stories[0]).not.toHaveProperty("sourceExcerpt");

    const local = discover.segments.find((s) => s.speaker === "local")!;
    expect(local).toMatchObject({
      text: "Central Station",
      clipKey: "station-name",
      pinKey: "station",
    });
    expect(local.words.map((w) => w.text)).toEqual(["Central", "Station"]);
    const card = discover.segments[2];
    expect(card.text).toContain("trams is a place");
    expect(card.sources[0].url).toBe("https://example.org/trams");

    const home = await t.query(api.public.home, {});
    expect(home).toHaveLength(1);
    expect(home[0].edition.tracks.map((t) => t.mode)).toEqual([
      "discover",
      "today",
    ]);
  });

  test("a failed generation keeps the previous edition live", async () => {
    const t = setup();
    await seedCity(t);
    await cacheNarration(t);
    await publishCurated(t);
    const before = await t.query(api.public.city, { slug: SLUG });

    // No partner keys: gathering cannot read any source.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    const run = await t.mutation(internal.jobs.startEdition, {
      citySlug: SLUG,
    });
    expect(run.started).toBe(true);
    await settle(t);
    vi.unstubAllGlobals();

    const job = await t.query(internal.jobs.status, { jobId: run.jobId! });
    expect(job!.status).toBe("failed");
    expect(job!.error).toContain("FIRECRAWL_API_KEY is not set");
    const after = await t.query(api.public.city, { slug: SLUG });
    expect(after!.edition.id).toBe(before!.edition.id);
  });

  test("missing narration without a key fails with a clear error", async () => {
    const t = setup();
    await seedCity(t);

    const job = await publishCurated(t);
    expect(job!.status).toBe("failed");
    expect(job!.error).toContain("ASSEMBLYAI_API_KEY is not set");
    expect(await t.query(api.public.city, { slug: SLUG })).toBeNull();
    expect(await t.query(api.public.home, {})).toEqual([]);
  });
});

describe("job idempotency", () => {
  test("one job per city and date, at most three attempts", async () => {
    const t = setup();
    await seedCity(t);
    const start = () =>
      t.mutation(internal.jobs.startEdition, { citySlug: SLUG });

    const first = await start();
    expect(first.started).toBe(true);
    expect(await start()).toMatchObject({
      started: false,
      jobId: first.jobId,
      reason: "already running",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    await settle(t);
    expect((await start()).started).toBe(true);
    await settle(t);
    expect((await start()).started).toBe(true);
    await settle(t);
    expect(await start()).toMatchObject({
      started: false,
      reason: "out of attempts for today",
    });
    vi.unstubAllGlobals();

    const jobs = await t.run(
      async (ctx) => await ctx.db.query("jobs").take(10),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ localDate: DATE, attempts: 3 });
  });

  test("the hourly check only acts in the city's morning", async () => {
    const t = setup();
    await seedCity(t);

    vi.setSystemTime(Date.parse("2026-12-28T12:05:00Z"));
    expect(await t.mutation(internal.jobs.startDue, {})).toBe(0);

    vi.setSystemTime(Date.parse("2026-12-29T06:05:00Z"));
    expect(await t.mutation(internal.jobs.startDue, {})).toBe(1);

    // An edition dated ahead of today is left alone.
    await t.run(async (ctx) => {
      await ctx.db.insert("editions", {
        citySlug: SLUG,
        localDate: "2026-12-30",
        status: "published",
        origin: "curated",
        teaser: "",
        publishedAt: Date.now(),
        stories: [],
        tracks: [],
      });
    });
    expect(await t.mutation(internal.jobs.startDue, {})).toBe(0);
  });
});
