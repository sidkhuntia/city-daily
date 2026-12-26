/** The only functions the web client can call. Read-only, published data only. */
import { v } from "convex/values";
import type { CityBundle, HomeCity } from "../shared/types";
import { query } from "./_generated/server";

export const home = query({
  args: {},
  handler: async (): Promise<HomeCity[]> => {
    return [];
  },
});

export const city = query({
  args: { slug: v.string() },
  handler: async (): Promise<CityBundle | null> => {
    return null;
  },
});
