/**
 * Neighbourhood walks. Anyone may open one; the first visit to an area starts
 * the survey, the writing and the recording, and every page follows live.
 */
import tzlookup from "@photostructure/tz-lookup";
import { ConvexError, v } from "convex/values";
import { SESSION } from "../shared/ask";
import type { LngLat, Track } from "../shared/types";
import {
  AREA_KEY,
  type AreaView,
  type Economy,
  type FeaturedArea,
  type WalkView,
} from "../shared/walk";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { DAY_MS, MINUTE_MS } from "./lib/time";
import { rateLimiter } from "./limits";
import {
  arrival,
  economy,
  lngLat,
  nearby,
  rent,
  walkKind,
  walkSegment,
  walkStatus,
  walkStop,
} from "./schema";

/** A walk that has shown no progress for this long is dead. */
const STALLED_MS = 12 * MINUTE_MS;
const RETRY_AFTER_MS = 20_000;
/** Shops close and timetables change, so an old survey is made again. */
export const SURVEY_FRESH_MS = 14 * DAY_MS;
export const MAX_FEATURED = 12;

export const areaByKey = (ctx: QueryCtx, key: string) =>
  ctx.db
    .query("areas")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();

const walkOf = (ctx: QueryCtx, areaKey: string, kind: "visit" | "move") =>
  ctx.db
    .query("walks")
    .withIndex("by_area_and_kind", (q) =>
      q.eq("areaKey", areaKey).eq("kind", kind),
    )
    .unique();

export const area = query({
  args: { key: v.string() },
  handler: async (ctx, { key }): Promise<AreaView | null> => {
    const row = await areaByKey(ctx, key);
    if (!row) return null;
    return {
      key: row.key,
      name: row.name,
      city: row.city,
      country: row.country,
      countryCode: row.countryCode,
      timezone: row.timezone,
      center: row.center as LngLat,
      nearby: (row.nearby ?? null) as AreaView["nearby"],
      arrival: row.arrival ?? null,
      rent: row.rent ?? null,
    };
  },
});

async function trackOf(
  ctx: QueryCtx,
  walk: Doc<"walks">,
): Promise<Track | null> {
  if (!walk.audioStorageId || !walk.segments || !walk.durationMs) return null;
  const audioUrl = await ctx.storage.getUrl(walk.audioStorageId);
  if (!audioUrl) return null;
  return {
    mode: walk.kind,
    audioUrl,
    durationMs: walk.durationMs,
    segments: walk.segments.map(({ stop, ...segment }) => ({
      ...segment,
      chapter: `stop:${stop}` as const,
      speaker: "host" as const,
    })),
  };
}

export const walk = query({
  args: { key: v.string(), kind: walkKind },
  handler: async (ctx, { key, kind }): Promise<WalkView | null> => {
    const row = await walkOf(ctx, key, kind);
    if (!row) return null;
    return {
      kind,
      status: row.status,
      opening: row.opening ?? "",
      closing: row.closing ?? "",
      stops: (row.stops ?? []) as WalkView["stops"],
      route: (row.route ?? []) as LngLat[],
      distance: row.distance ?? 0,
      track: await trackOf(ctx, row),
      editionId: `${row._id}:${row.audioStorageId ?? ""}`,
    };
  },
});

export const featured = query({
  args: {},
  handler: async (ctx): Promise<FeaturedArea[]> => {
    const rows = await ctx.db
      .query("areas")
      .withIndex("by_featured", (q) => q.gt("featured", 0))
      .take(MAX_FEATURED);
    const found = await Promise.all(
      rows.map(async (row) => {
        const [visit, move] = await Promise.all([
          walkOf(ctx, row.key, "visit"),
          walkOf(ctx, row.key, "move"),
        ]);
        const ready = [visit, move].filter((w) => w?.status === "ready");
        if (ready.length === 0) return null;
        const stops = (visit ?? move)?.stops ?? [];
        return {
          key: row.key,
          name: row.name,
          city: row.city,
          country: row.country,
          timezone: row.timezone,
          center: row.center as LngLat,
          hero: stops.find((s) => s.media)?.media ?? null,
          highlights: stops.slice(0, 3).map((s) => s.name),
          walks: ready.map((w) => ({
            kind: w!.kind,
            stops: w!.stops?.length ?? 0,
            durationMs: w!.durationMs ?? 0,
          })),
        };
      }),
    );
    return found.filter((a) => a !== null);
  },
});

export const economies = query({
  args: {},
  handler: async (ctx): Promise<Economy[]> =>
    (await ctx.db.query("economies").order("desc").first())?.list ?? [],
});

export const economyList = internalQuery({
  args: {},
  handler: async (ctx): Promise<Economy[]> =>
    (await ctx.db.query("economies").order("desc").first())?.list ?? [],
});

async function begin(
  ctx: MutationCtx,
  key: string,
  kind: "visit" | "move",
  existing: Doc<"walks"> | null,
) {
  const fresh = { status: "queued" as const, updatedAt: Date.now() };
  if (existing) {
    await ctx.db.patch("walks", existing._id, { ...fresh, error: undefined });
  } else {
    await ctx.db.insert("walks", { areaKey: key, kind, ...fresh });
  }
  await ctx.scheduler.runAfter(0, internal.tour.build.start, { key, kind });
}

/** Starts a walk nobody has asked for before, or one that failed. */
export const open = mutation({
  args: { sessionId: v.string(), key: v.string(), kind: walkKind },
  returns: v.null(),
  handler: async (ctx, { sessionId, key, kind }) => {
    if (!SESSION.test(sessionId)) throw new ConvexError("Invalid session.");
    if (!AREA_KEY.test(key)) throw new ConvexError("Unknown place.");
    const existing = await walkOf(ctx, key, kind);
    if (existing) {
      const idle = Date.now() - existing.updatedAt;
      const dead =
        existing.status === "failed"
          ? idle > RETRY_AFTER_MS
          : existing.status !== "ready" && idle > STALLED_MS;
      if (!dead) return null;
    }
    const visitor = await rateLimiter.limit(ctx, "walksPerVisitor", {
      key: sessionId,
    });
    if (!visitor.ok) {
      throw new ConvexError(
        "That’s a lot of new walks. Try again in ten minutes, or open one that’s ready.",
      );
    }
    const everyone = await rateLimiter.limit(ctx, "walksPerDay");
    if (!everyone.ok) {
      throw new ConvexError(
        "Today’s free recordings are used up. The walks on the front page still play.",
      );
    }
    await begin(ctx, key, kind, existing);
    return null;
  },
});

/** Makes (or remakes) a walk for the front page. Run from the command line. */
export const feature = internalMutation({
  args: {
    key: v.string(),
    kind: walkKind,
    order: v.number(),
    resurvey: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, { key, kind, order, resurvey }) => {
    if (!AREA_KEY.test(key)) throw new Error(`${key} is not an area key`);
    const row = await areaByKey(ctx, key);
    if (row) {
      // Survey again: the point of remaking a walk is fresh facts.
      await ctx.db.patch("areas", row._id, {
        featured: order,
        ...(resurvey
          ? { name: "", nearby: undefined, arrival: undefined }
          : {}),
      });
    } else {
      // Filled in by the survey; the order is kept.
      await ctx.db.insert("areas", {
        key,
        name: "",
        city: "",
        country: "",
        countryCode: "",
        timezone: "UTC",
        center: [0, 0],
        featured: order,
      });
    }
    await begin(ctx, key, kind, await walkOf(ctx, key, kind));
    return null;
  },
});

export const areaFor = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const row = await areaByKey(ctx, key);
    return row?.name ? row : null;
  },
});

export const saveArea = internalMutation({
  args: {
    key: v.string(),
    name: v.string(),
    city: v.string(),
    country: v.string(),
    countryCode: v.string(),
    center: lngLat,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const [lng, lat] = args.center;
    const doc = { ...args, timezone: tzlookup(lat, lng) };
    const existing = await areaByKey(ctx, args.key);
    if (existing) await ctx.db.patch("areas", existing._id, doc);
    else await ctx.db.insert("areas", doc);
    return null;
  },
});

/** Each part of the survey is saved as it arrives, so pages fill in live. */
export const savePart = internalMutation({
  args: {
    key: v.string(),
    nearby: v.optional(nearby),
    arrival: v.optional(arrival),
    rent: v.optional(rent),
  },
  returns: v.null(),
  handler: async (ctx, { key, ...part }) => {
    const existing = await areaByKey(ctx, key);
    if (!existing) return null;
    await ctx.db.patch("areas", existing._id, {
      ...part,
      ...(part.nearby ? { surveyedAt: Date.now() } : {}),
    });
    return null;
  },
});

export const progress = internalMutation({
  args: { key: v.string(), kind: walkKind, status: walkStatus },
  returns: v.null(),
  handler: async (ctx, { key, kind, status }) => {
    const row = await walkOf(ctx, key, kind);
    if (row) {
      await ctx.db.patch("walks", row._id, { status, updatedAt: Date.now() });
    }
    return null;
  },
});

/** The words, readable while the host is still recording them. */
export const saveText = internalMutation({
  args: {
    key: v.string(),
    kind: walkKind,
    opening: v.string(),
    closing: v.string(),
    stops: v.array(walkStop),
    route: v.array(lngLat),
    distance: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { key, kind, ...text }) => {
    const row = await walkOf(ctx, key, kind);
    if (!row) return null;
    // Old audio would no longer match the words.
    if (row.audioStorageId) await ctx.storage.delete(row.audioStorageId);
    await ctx.db.patch("walks", row._id, {
      ...text,
      audioStorageId: undefined,
      segments: undefined,
      durationMs: undefined,
      status: "recording",
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const saveTrack = internalMutation({
  args: {
    key: v.string(),
    kind: walkKind,
    audioStorageId: v.id("_storage"),
    durationMs: v.number(),
    segments: v.array(walkSegment),
  },
  returns: v.null(),
  handler: async (ctx, { key, kind, ...track }) => {
    const row = await walkOf(ctx, key, kind);
    if (!row) {
      await ctx.storage.delete(track.audioStorageId);
      return null;
    }
    if (row.audioStorageId) await ctx.storage.delete(row.audioStorageId);
    await ctx.db.patch("walks", row._id, {
      ...track,
      status: "ready",
      updatedAt: Date.now(),
      error: undefined,
    });
    return null;
  },
});

export const fail = internalMutation({
  args: { key: v.string(), kind: walkKind, error: v.string() },
  returns: v.null(),
  handler: async (ctx, { key, kind, error }) => {
    const row = await walkOf(ctx, key, kind);
    if (!row || row.status === "ready") return null;
    // Remaking a walk failed before its text was touched: the old one stands.
    if (row.audioStorageId && /^(queued|surveying)$/.test(row.status)) {
      await ctx.db.patch("walks", row._id, { status: "ready" });
      return null;
    }
    await ctx.db.patch("walks", row._id, {
      status: "failed",
      error: error.slice(0, 500),
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const economiesAge = internalQuery({
  args: {},
  returns: v.union(v.number(), v.null()),
  handler: async (ctx) => {
    const row = await ctx.db.query("economies").order("desc").first();
    return row ? Date.now() - row.retrievedAt : null;
  },
});

export const saveEconomies = internalMutation({
  args: { list: v.array(economy) },
  returns: v.null(),
  handler: async (ctx, { list }) => {
    const row = await ctx.db.query("economies").first();
    const doc = { list, retrievedAt: Date.now() };
    if (row) await ctx.db.replace("economies", row._id, doc);
    else await ctx.db.insert("economies", doc);
    return null;
  },
});
