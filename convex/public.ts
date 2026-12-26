/** The only functions the web client can call. Read-only, published data only. */
import { v } from "convex/values";
import type {
  City,
  CityBundle,
  HomeCity,
  MediaAsset,
  PronunciationClip,
  Track,
  Weather,
} from "../shared/types";
import type { Doc } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { cityBySlug, guideOf } from "./catalog";

async function publishedEdition(ctx: QueryCtx, citySlug: string) {
  const edition = await ctx.db
    .query("editions")
    .withIndex("by_city_and_status", (q) =>
      q.eq("citySlug", citySlug).eq("status", "published"),
    )
    .order("desc")
    .first();
  return edition && edition.publishedAt !== undefined ? edition : null;
}

async function audioTracks(
  ctx: QueryCtx,
  edition: Doc<"editions">,
): Promise<Track[]> {
  return await Promise.all(
    edition.tracks.map(async (track) => {
      const audioUrl = await ctx.storage.getUrl(track.audioStorageId);
      if (!audioUrl) throw new Error("Published audio is missing from storage");
      return {
        mode: track.mode,
        audioUrl,
        durationMs: track.durationMs,
        segments: track.segments,
      };
    }),
  );
}

function meta(edition: Doc<"editions">) {
  return {
    id: edition._id,
    localDate: edition.localDate,
    publishedAt: edition.publishedAt ?? edition._creationTime,
    teaser: edition.teaser,
  };
}

function cityView(city: Doc<"cities">): City {
  const { slug, name, country, timezone, zoom, heroMediaKey, order } = city;
  const center: [number, number] = [city.center[0], city.center[1]];
  return {
    slug,
    name,
    country,
    timezone,
    center,
    zoom,
    heroMediaKey,
    order,
  };
}

function mediaView({
  _id,
  _creationTime,
  citySlug: _citySlug,
  ...asset
}: Doc<"media">): MediaAsset {
  return asset;
}

async function weatherOf(
  ctx: QueryCtx,
  citySlug: string,
): Promise<Weather | null> {
  const row = await ctx.db
    .query("weather")
    .withIndex("by_city", (q) => q.eq("citySlug", citySlug))
    .unique();
  if (!row) return null;
  const { _id, _creationTime, citySlug: _slug, ...weather } = row;
  return weather;
}

const lngLat = (value: number[]): [number, number] => [value[0], value[1]];

export const home = query({
  args: {},
  handler: async (ctx): Promise<HomeCity[]> => {
    const cities = await ctx.db
      .query("cities")
      .withIndex("by_active_and_order", (q) => q.eq("active", true))
      .take(20);

    const entries = await Promise.all(
      cities.map(async (city): Promise<HomeCity | null> => {
        const edition = await publishedEdition(ctx, city.slug);
        if (!edition) return null;
        const hero = await ctx.db
          .query("media")
          .withIndex("by_city_and_key", (q) =>
            q.eq("citySlug", city.slug).eq("key", city.heroMediaKey),
          )
          .unique();
        if (!hero) return null;
        const tracks = await audioTracks(ctx, edition);
        return {
          city: cityView(city),
          hero: mediaView(hero),
          weather: await weatherOf(ctx, city.slug),
          edition: {
            ...meta(edition),
            tracks: tracks.map(({ mode, audioUrl, durationMs }) => ({
              mode,
              audioUrl,
              durationMs,
            })),
          },
        };
      }),
    );
    return entries.filter((entry) => entry !== null);
  },
});

export const city = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }): Promise<CityBundle | null> => {
    const city = await cityBySlug(ctx, slug);
    if (!city?.active) return null;
    const edition = await publishedEdition(ctx, slug);
    if (!edition) return null;
    const guide = await guideOf(ctx, slug);

    const clips = await Promise.all(
      guide.clips
        .filter((clip) => clip.transcriptId !== undefined)
        .map(async (clip): Promise<PronunciationClip> => {
          const audioUrl = await ctx.storage.getUrl(clip.storageId);
          if (!audioUrl) throw new Error(`Recording ${clip.key} is missing`);
          return {
            key: clip.key,
            place: clip.place,
            accent: clip.accent,
            audioUrl,
            durationMs: clip.durationMs,
            transcript: clip.transcript,
            words: clip.words,
            nameStartMs: clip.nameStartMs,
            nameEndMs: clip.nameEndMs,
            ...(clip.pinKey ? { pinKey: clip.pinKey } : {}),
            license: clip.license,
            licenseUrl: clip.licenseUrl,
            sourceUrl: clip.sourceUrl,
            attribution: clip.attribution,
          };
        }),
    );

    return {
      city: cityView(city),
      edition: { ...meta(edition), tracks: await audioTracks(ctx, edition) },
      pins: guide.pins.map(
        ({ _id, _creationTime, citySlug: _citySlug, ...pin }) => ({
          ...pin,
          coordinates: lngLat(pin.coordinates),
        }),
      ),
      cards: guide.cards
        .map(({ _id, _creationTime, citySlug: _citySlug, ...card }) => card)
        .sort((a, b) => a.order - b.order),
      stories: edition.stories.map(
        ({ sourceExcerpt: _excerpt, ...story }) => story,
      ),
      routes: guide.routes.map(
        ({ _id, _creationTime, citySlug: _citySlug, ...route }) => ({
          ...route,
          coordinates: route.coordinates.map(lngLat),
        }),
      ),
      media: Object.fromEntries(
        guide.media.map((asset) => [asset.key, mediaView(asset)]),
      ),
      clips,
      weather: await weatherOf(ctx, slug),
    };
  },
});
