/** The narration cache: one row and one PCM file per voice and line. */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { word } from "../schema";

export const lookup = internalQuery({
  args: { hashes: v.array(v.string()) },
  handler: async (ctx, { hashes }) => {
    const rows = await Promise.all(
      hashes.map((hash) =>
        ctx.db
          .query("speech")
          .withIndex("by_hash", (q) => q.eq("hash", hash))
          .first(),
      ),
    );
    return rows.filter((row) => row !== null);
  },
});

export const save = internalMutation({
  args: {
    hash: v.string(),
    voiceId: v.string(),
    text: v.string(),
    storageId: v.id("_storage"),
    sampleRate: v.number(),
    durationMs: v.number(),
    words: v.array(word),
    provider: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("speech")
      .withIndex("by_hash", (q) => q.eq("hash", args.hash))
      .first();
    if (existing) {
      // Another run made the same line first; keep theirs.
      await ctx.storage.delete(args.storageId);
    } else {
      await ctx.db.insert("speech", { ...args, lastUsedAt: Date.now() });
    }
    return null;
  },
});

/** Marks lines as still in use so pruning keeps them. */
export const touch = internalMutation({
  args: { ids: v.array(v.id("speech")) },
  returns: v.null(),
  handler: async (ctx, { ids }) => {
    for (const id of ids) {
      await ctx.db.patch("speech", id, { lastUsedAt: Date.now() });
    }
    return null;
  },
});
