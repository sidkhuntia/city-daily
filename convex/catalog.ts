/** Everything a script for one city and date may refer to. */
import { v } from "convex/values";
import { internalQuery, type QueryCtx } from "./_generated/server";

export async function cityBySlug(ctx: QueryCtx, slug: string) {
  return await ctx.db
    .query("cities")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
}

/** The permanent guide of one city. Cities are small, so the reads are bounded. */
export async function guideOf(ctx: QueryCtx, citySlug: string) {
  const [media, cards, pins, routes, clips] = await Promise.all([
    ctx.db
      .query("media")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(200),
    ctx.db
      .query("cards")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(100),
    ctx.db
      .query("pins")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(200),
    ctx.db
      .query("routes")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(50),
    ctx.db
      .query("clips")
      .withIndex("by_city_and_key", (q) => q.eq("citySlug", citySlug))
      .take(50),
  ]);
  return { media, cards, pins, routes, clips };
}

export async function loadCatalog(
  ctx: QueryCtx,
  citySlug: string,
  localDate: string,
) {
  const city = await cityBySlug(ctx, citySlug);
  if (!city) throw new Error(`Unknown city "${citySlug}"`);
  const stories = await ctx.db
    .query("stories")
    .withIndex("by_city_and_date", (q) =>
      q.eq("citySlug", citySlug).eq("localDate", localDate),
    )
    .take(100);
  return { city, stories, ...(await guideOf(ctx, citySlug)) };
}

export const load = internalQuery({
  args: { citySlug: v.string(), localDate: v.string() },
  handler: async (ctx, { citySlug, localDate }) =>
    await loadCatalog(ctx, citySlug, localDate),
});

export const city = internalQuery({
  args: { citySlug: v.string() },
  handler: async (ctx, { citySlug }) => await cityBySlug(ctx, citySlug),
});
