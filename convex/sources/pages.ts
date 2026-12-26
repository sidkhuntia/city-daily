/** Cache of what Firecrawl returned, so credits are spent once a day. */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";

export const get = internalQuery({
  args: { url: v.string(), since: v.number() },
  handler: async (ctx, { url, since }) => {
    const page = await ctx.db
      .query("pages")
      .withIndex("by_url", (q) => q.eq("url", url))
      .first();
    return page && page.retrievedAt >= since ? page : null;
  },
});

export const save = internalMutation({
  args: {
    url: v.string(),
    title: v.string(),
    markdown: v.string(),
    publishedAt: v.optional(v.string()),
    retrievedAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("pages")
      .withIndex("by_url", (q) => q.eq("url", args.url))
      .first();
    if (existing) await ctx.db.replace("pages", existing._id, args);
    else await ctx.db.insert("pages", args);
    return null;
  },
});
