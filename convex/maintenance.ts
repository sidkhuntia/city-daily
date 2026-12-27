/** Keeps storage inside the free gigabyte. */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { DAY_MS } from "./lib/time";
import { areaByKey, MAX_FEATURED } from "./walks";

const BATCH = 50;
/** Guide narration is used daily, so only one-off news lines ever get this old. */
const SPEECH_UNUSED_DAYS = 14;
const PAGE_DAYS = 3;
const QUESTION_DAYS = 7;
/** Walks on the front page stay; any other is made again when asked for. */
const WALK_DAYS = 10;
const WALK_BATCH = 20;

export const prune = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const speech = await ctx.db
      .query("speech")
      .withIndex("by_lastUsedAt", (q) =>
        q.lt("lastUsedAt", Date.now() - SPEECH_UNUSED_DAYS * DAY_MS),
      )
      .take(BATCH);
    for (const row of speech) {
      await ctx.storage.delete(row.storageId);
      await ctx.db.delete("speech", row._id);
    }
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_retrievedAt", (q) =>
        q.lt("retrievedAt", Date.now() - PAGE_DAYS * DAY_MS),
      )
      .take(BATCH);
    for (const row of pages) await ctx.db.delete("pages", row._id);
    const questions = await ctx.db
      .query("questions")
      .withIndex("by_creation_time", (q) =>
        q.lt("_creationTime", Date.now() - QUESTION_DAYS * DAY_MS),
      )
      .take(BATCH);
    for (const row of questions) {
      if (row.speechStorageId) await ctx.storage.delete(row.speechStorageId);
      await ctx.db.delete("questions", row._id);
    }

    const walks = await ctx.db
      .query("walks")
      .withIndex("by_updatedAt", (q) =>
        q.lt("updatedAt", Date.now() - WALK_DAYS * DAY_MS),
      )
      .take(WALK_BATCH + 2 * MAX_FEATURED);
    let removed = 0;
    for (const row of walks) {
      const area = await areaByKey(ctx, row.areaKey);
      if (area?.featured) continue;
      if (row.audioStorageId) await ctx.storage.delete(row.audioStorageId);
      await ctx.db.delete("walks", row._id);
      removed++;
    }

    if (
      [speech, pages, questions].some((rows) => rows.length === BATCH) ||
      removed >= WALK_BATCH
    ) {
      await ctx.scheduler.runAfter(0, internal.maintenance.prune, {});
    }
    return null;
  },
});
