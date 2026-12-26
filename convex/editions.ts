/**
 * Publication: validate and swap the live edition in one transaction. Anything
 * that fails is recorded as rejected and the last good edition stays live.
 */
import { v, type Infer } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { loadCatalog } from "./catalog";
import { localDate } from "./lib/time";
import { validateEdition } from "./lib/validate";
import { story, track, type StoryDoc, type TrackDoc } from "./schema";

/** Superseded editions that keep their audio, for players still on them. */
const KEPT_SUPERSEDED = 2;

export const publication = v.object({
  status: v.union(
    v.literal("published"),
    v.literal("rejected"),
    v.literal("skipped"),
  ),
  editionId: v.union(v.id("editions"), v.null()),
  problems: v.array(v.string()),
});
export type Publication = Infer<typeof publication>;

const candidate = {
  citySlug: v.string(),
  localDate: v.string(),
  origin: v.union(v.literal("curated"), v.literal("generated")),
  teaser: v.string(),
  tracks: v.array(track),
  /** Lets a curated re-seed replace a generated edition of the same date. */
  force: v.optional(v.boolean()),
};

async function deleteAudio(ctx: MutationCtx, tracks: TrackDoc[]) {
  for (const { audioStorageId } of tracks) {
    if (await ctx.db.system.get("_storage", audioStorageId)) {
      await ctx.storage.delete(audioStorageId);
    }
  }
}

async function publishedOf(ctx: MutationCtx, citySlug: string) {
  return await ctx.db
    .query("editions")
    .withIndex("by_city_and_status", (q) =>
      q.eq("citySlug", citySlug).eq("status", "published"),
    )
    .order("desc")
    .take(5);
}

async function pruneSuperseded(ctx: MutationCtx, citySlug: string) {
  const recent = await ctx.db
    .query("editions")
    .withIndex("by_city_and_status", (q) =>
      q.eq("citySlug", citySlug).eq("status", "superseded"),
    )
    .order("desc")
    .take(20);
  for (const edition of recent.slice(KEPT_SUPERSEDED)) {
    if (edition.tracks.length === 0) continue;
    await deleteAudio(ctx, edition.tracks);
    await ctx.db.patch("editions", edition._id, { tracks: [] });
  }
}

export const publish = internalMutation({
  args: candidate,
  returns: publication,
  handler: async (ctx, args): Promise<Publication> => {
    const { citySlug, origin, teaser, tracks, force } = args;
    const catalog = await loadCatalog(ctx, citySlug, args.localDate);

    const live = await publishedOf(ctx, citySlug);
    const current = live[0];
    const outdated =
      current &&
      (current.localDate > args.localDate ||
        (!force &&
          origin === "curated" &&
          current.origin === "generated" &&
          current.localDate === args.localDate));
    if (outdated) {
      await deleteAudio(ctx, tracks);
      return {
        status: "skipped",
        editionId: null,
        problems: [`A newer edition (${current.localDate}) is already live`],
      };
    }

    const storyKeys = new Set(
      tracks.flatMap((t) => t.segments.flatMap((s) => s.storyKey ?? [])),
    );
    const stories: StoryDoc[] = catalog.stories
      .filter((s) => storyKeys.has(s.key))
      .map(
        ({ _id, _creationTime, citySlug: _c, localDate: _d, ...rest }) => rest,
      );

    const problems = validateEdition({
      origin,
      localDate: args.localDate,
      today: localDate(catalog.city.timezone, Date.now()),
      tracks,
      stories,
      keys: {
        pins: new Set(catalog.pins.map((p) => p.key)),
        media: new Set(catalog.media.map((m) => m.key)),
        routes: new Set(catalog.routes.map((r) => r.key)),
        clips: new Set(catalog.clips.map((c) => c.key)),
      },
      cardNarrations: new Set(catalog.cards.map((c) => c.narration)),
    });
    for (const { audioStorageId, mode } of tracks) {
      if (!(await ctx.db.system.get("_storage", audioStorageId))) {
        problems.push(`${mode} audio was not stored`);
      }
    }

    const edition = {
      citySlug,
      localDate: args.localDate,
      origin,
      teaser,
      stories,
    };
    if (problems.length > 0) {
      await deleteAudio(ctx, tracks);
      const editionId: Id<"editions"> = await ctx.db.insert("editions", {
        ...edition,
        status: "rejected",
        tracks: [],
        problems,
      });
      return { status: "rejected", editionId, problems };
    }

    for (const old of live) {
      await ctx.db.patch("editions", old._id, { status: "superseded" });
    }
    const editionId: Id<"editions"> = await ctx.db.insert("editions", {
      ...edition,
      status: "published",
      publishedAt: Date.now(),
      tracks,
    });
    await pruneSuperseded(ctx, citySlug);
    return { status: "published", editionId, problems: [] };
  },
});

/** Replaces the stored picks for one city and date with this run's. */
export const saveStories = internalMutation({
  args: {
    citySlug: v.string(),
    localDate: v.string(),
    stories: v.array(story),
  },
  returns: v.null(),
  handler: async (ctx, { citySlug, localDate, stories }) => {
    for (const next of stories) {
      const existing = await ctx.db
        .query("stories")
        .withIndex("by_city_and_date", (q) =>
          q.eq("citySlug", citySlug).eq("localDate", localDate),
        )
        .take(100);
      const match = existing.find((s) => s.key === next.key);
      const doc = { citySlug, localDate, ...next };
      if (match) await ctx.db.replace("stories", match._id, doc);
      else await ctx.db.insert("stories", doc);
    }
    return null;
  },
});
