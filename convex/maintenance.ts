/** Keeps storage inside the free gigabyte. */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { DAY_MS } from "./lib/time";

const BATCH = 50;
/** Guide narration is used daily, so only one-off news lines ever get this old. */
const SPEECH_UNUSED_DAYS = 14;
const PAGE_DAYS = 3;
const QUESTION_DAYS = 7;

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

    if ([speech, pages, questions].some((rows) => rows.length === BATCH)) {
      await ctx.scheduler.runAfter(0, internal.maintenance.prune, {});
    }
    return null;
  },
});
