/**
 * Loads a hand-verified content file (see shared/content.ts). Every function
 * is idempotent; scripts/seed/seed.mjs drives them through `npx convex run`.
 */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { cityBySlug } from "./catalog";
import { started, startJob, type Started } from "./jobs";
import schema, { editionScript, story, word } from "./schema";

const { tables } = schema;

type GuideTable = "media" | "cards" | "pins" | "routes";

/** Makes a city's rows in one table match the file exactly. */
async function replaceRows<T extends GuideTable>(
  ctx: MutationCtx,
  table: T,
  citySlug: string,
  rows: ({ key: string } & Record<string, unknown>)[],
) {
  // Widened, so the shared index can be named for any of the four tables.
  const shared: GuideTable = table;
  const existing = await ctx.db
    .query(shared)
    .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
    .take(500);
  const byKey = new Map(existing.map((row) => [row.key, row._id]));
  for (const row of rows) {
    const doc = { ...row, citySlug } as never;
    const id = byKey.get(row.key);
    if (id) await ctx.db.replace(table, id as never, doc);
    else await ctx.db.insert(table, doc);
    byKey.delete(row.key);
  }
  for (const id of byKey.values()) await ctx.db.delete(table, id as never);
}

export const importCity = internalMutation({
  args: {
    city: tables.cities.validator.omit(
      "active",
      "voiceId",
      "newsQueries",
      "trustedSources",
      "guidePages",
    ),
    voiceId: v.string(),
    newsQueries: v.array(v.string()),
    trustedSources: tables.cities.validator.fields.trustedSources,
    guidePages: v.array(v.string()),
    holdUntil: v.optional(v.string()),
    media: v.array(tables.media.validator.omit("citySlug")),
    pins: v.array(tables.pins.validator.omit("citySlug")),
    cards: v.array(tables.cards.validator.omit("citySlug")),
    routes: v.array(tables.routes.validator.omit("citySlug")),
    storiesDate: v.string(),
    stories: v.array(story),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { city, media, pins, cards, routes, stories, storiesDate } = args;
    const slug = city.slug;

    const settings = {
      ...city,
      active: true,
      voiceId: args.voiceId,
      newsQueries: args.newsQueries,
      trustedSources: args.trustedSources,
      guidePages: args.guidePages,
      holdUntil: args.holdUntil,
    };
    const existing = await cityBySlug(ctx, slug);
    if (existing) await ctx.db.replace("cities", existing._id, settings);
    else await ctx.db.insert("cities", settings);

    await replaceRows(ctx, "media", slug, media);
    await replaceRows(ctx, "pins", slug, pins);
    await replaceRows(ctx, "cards", slug, cards);
    await replaceRows(ctx, "routes", slug, routes);

    const guide = await ctx.db
      .query("guides")
      .withIndex("by_city_and_status", (q) =>
        q.eq("citySlug", slug).eq("status", "published"),
      )
      .first();
    if (guide) {
      await ctx.db.patch("guides", guide._id, { reviewedAt: Date.now() });
    } else {
      await ctx.db.insert("guides", {
        citySlug: slug,
        version: 1,
        status: "published",
        reviewedAt: Date.now(),
      });
    }

    const dated = await ctx.db
      .query("stories")
      .withIndex("by_city_and_date", (q) =>
        q.eq("citySlug", slug).eq("localDate", storiesDate),
      )
      .take(100);
    for (const next of stories) {
      const match = dated.find((s) => s.key === next.key);
      const doc = { citySlug: slug, localDate: storiesDate, ...next };
      if (match) await ctx.db.replace("stories", match._id, doc);
      else await ctx.db.insert("stories", doc);
    }
    return null;
  },
});

/** Which recordings are already stored, so the script uploads only changes. */
export const clipHashes = internalQuery({
  args: { citySlug: v.string() },
  returns: v.record(v.string(), v.string()),
  handler: async (ctx, { citySlug }) => {
    const clips = await ctx.db
      .query("clips")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(50);
    return Object.fromEntries(clips.map((c) => [c.key, c.fileHash]));
  },
});

export const uploadUrl = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

export const importClip = internalMutation({
  args: {
    citySlug: v.string(),
    clip: tables.clips.validator.pick(
      "key",
      "place",
      "accent",
      "fileHash",
      "datasetTranscript",
      "pinKey",
      "license",
      "licenseUrl",
      "sourceUrl",
      "attribution",
    ),
    /** Present only when the recording was (re-)uploaded. */
    storageId: v.optional(v.id("_storage")),
  },
  returns: v.null(),
  handler: async (ctx, { citySlug, clip, storageId }) => {
    const existing = await ctx.db
      .query("clips")
      .withIndex("by_city_and_key", (q) =>
        q.eq("citySlug", citySlug).eq("key", clip.key),
      )
      .unique();
    const heard = {
      transcript: "",
      words: [] as (typeof word.type)[],
      durationMs: 0,
      nameStartMs: 0,
      nameEndMs: 0,
    };

    if (!existing) {
      if (!storageId) throw new Error(`Recording ${clip.key} was not uploaded`);
      await ctx.db.insert("clips", { citySlug, ...clip, ...heard, storageId });
      return null;
    }
    if (storageId && storageId !== existing.storageId) {
      // New audio: the old transcript no longer describes it.
      await ctx.storage.delete(existing.storageId);
      await ctx.db.replace("clips", existing._id, {
        citySlug,
        ...clip,
        ...heard,
        storageId,
      });
      return null;
    }
    await ctx.db.patch("clips", existing._id, clip);
    return null;
  },
});

export const removeClips = internalMutation({
  args: { citySlug: v.string(), keep: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { citySlug, keep }) => {
    const clips = await ctx.db
      .query("clips")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(50);
    for (const clip of clips) {
      if (keep.includes(clip.key)) continue;
      await ctx.storage.delete(clip.storageId);
      await ctx.db.delete("clips", clip._id);
    }
    return null;
  },
});

/**
 * Builds the curated edition through the same narrate → assemble → validate →
 * publish workflow generated editions use. Poll `jobs:status` for the result.
 */
export const publishCurated = internalMutation({
  args: {
    citySlug: v.string(),
    localDate: v.string(),
    script: editionScript,
    force: v.optional(v.boolean()),
  },
  returns: started,
  handler: async (ctx, args): Promise<Started> =>
    await startJob(ctx, {
      citySlug: args.citySlug,
      type: "curated",
      localDate: args.localDate,
      curated: args.script,
      force: args.force,
    }),
});
