/** Weather from Open-Meteo, cached per city and refreshed by a cron. */
import { v } from "convex/values";
import type { Weather } from "../shared/types";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from "./_generated/server";
import { forecastUrl, parseForecast } from "./lib/weather";
import { weatherFields } from "./schema";

async function refresh(
  ctx: ActionCtx,
  city: { slug: string; center: number[]; timezone: string },
) {
  const response = await fetch(forecastUrl(city.center, city.timezone));
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
  const weather = parseForecast(
    await response.json(),
    new Date().toISOString(),
  );
  await ctx.runMutation(internal.weather.save, {
    citySlug: city.slug,
    ...weather,
  });
}

export const refreshCity = internalAction({
  args: { citySlug: v.string() },
  returns: v.null(),
  handler: async (ctx, { citySlug }) => {
    const city = await ctx.runQuery(internal.catalog.city, { citySlug });
    if (!city) throw new Error(`Unknown city "${citySlug}"`);
    await refresh(ctx, city);
    return null;
  },
});

export const refreshAll = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cities: Doc<"cities">[] = await ctx.runQuery(
      internal.weather.activeCities,
      {},
    );
    const results = await Promise.allSettled(
      cities.map((city) => refresh(ctx, city)),
    );
    for (const result of results) {
      if (result.status === "rejected") console.warn(String(result.reason));
    }
    return null;
  },
});

export const activeCities = internalQuery({
  args: {},
  handler: async (ctx): Promise<Doc<"cities">[]> =>
    await ctx.db
      .query("cities")
      .withIndex("by_active_and_order", (q) => q.eq("active", true))
      .take(20),
});

export const current = internalQuery({
  args: { citySlug: v.string() },
  handler: async (ctx, { citySlug }): Promise<Weather | null> => {
    const row = await ctx.db
      .query("weather")
      .withIndex("by_city", (q) => q.eq("citySlug", citySlug))
      .unique();
    if (!row) return null;
    const { _id, _creationTime, citySlug: _slug, ...weather } = row;
    return weather;
  },
});

export const save = internalMutation({
  args: { citySlug: v.string(), ...weatherFields },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("weather")
      .withIndex("by_city", (q) => q.eq("citySlug", args.citySlug))
      .unique();
    if (existing) await ctx.db.replace("weather", existing._id, args);
    else await ctx.db.insert("weather", args);
    return null;
  },
});
