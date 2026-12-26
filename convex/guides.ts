/**
 * Guide drafts awaiting a person. Publishing means editing content/<city>.json
 * with verified narration and coordinates, then re-seeding.
 */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { guideDraft } from "./schema";

export const saveDraft = internalMutation({
  args: { citySlug: v.string(), draft: guideDraft },
  returns: v.null(),
  handler: async (ctx, { citySlug, draft }) => {
    const previous = await ctx.db
      .query("guides")
      .withIndex("by_city_and_status", (q) =>
        q.eq("citySlug", citySlug).eq("status", "draft"),
      )
      .take(10);
    for (const row of previous) await ctx.db.delete("guides", row._id);
    const published = await ctx.db
      .query("guides")
      .withIndex("by_city_and_status", (q) =>
        q.eq("citySlug", citySlug).eq("status", "published"),
      )
      .order("desc")
      .first();
    await ctx.db.insert("guides", {
      citySlug,
      version: (published?.version ?? 0) + 1,
      status: "draft",
      reviewedAt: Date.now(),
      draft,
    });
    return null;
  },
});

export const drafts = internalQuery({
  args: { citySlug: v.string() },
  handler: async (ctx, { citySlug }) =>
    await ctx.db
      .query("guides")
      .withIndex("by_city_and_status", (q) =>
        q.eq("citySlug", citySlug).eq("status", "draft"),
      )
      .take(10),
});
