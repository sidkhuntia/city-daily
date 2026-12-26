/** Database side of transcribing the human recordings. */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { word } from "../schema";

export const untranscribed = internalQuery({
  args: { citySlug: v.string() },
  handler: async (ctx, { citySlug }) => {
    const clips = await ctx.db
      .query("clips")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(50);
    return clips.filter((clip) => clip.transcriptId === undefined);
  },
});

export const saveTranscript = internalMutation({
  args: {
    clipId: v.id("clips"),
    /** The recording that was heard; ignored if the clip has since changed. */
    storageId: v.id("_storage"),
    transcriptId: v.string(),
    transcript: v.string(),
    words: v.array(word),
    durationMs: v.number(),
    nameStartMs: v.number(),
    nameEndMs: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { clipId, storageId, ...result }) => {
    const clip = await ctx.db.get("clips", clipId);
    if (clip?.storageId === storageId) {
      await ctx.db.patch("clips", clipId, result);
    }
    return null;
  },
});
