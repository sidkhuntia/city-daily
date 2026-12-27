/**
 * Finds out about an area: what stands there, how to reach it and what it
 * costs. Every part is saved as soon as it is known.
 */
import { v } from "convex/values";
import type { LngLat } from "../../shared/types";
import type { Arrival, Nearby, Spot } from "../../shared/walk";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { internalAction, type ActionCtx } from "../_generated/server";
import { DAY_MS, addDays, dateParts, localDate, zonedTime } from "../lib/time";
import { lngLat, sourceRef, stopEvidence, walkKind } from "../schema";
import { SURVEY_FRESH_MS } from "../walks";
import {
  airportDoor,
  cityCentre,
  footRoute,
  locate,
  nearestAirport,
  planJourney,
  readArticles,
  readEconomies,
  readFame,
  readGuidebook,
  readMap,
  readPhotos,
  type Article,
  type Guidebook,
} from "./fetchers";
import { metresBetween, shortestOrder, walkMinutes } from "./geo";
import {
  moveStops,
  overpassQuery,
  rankFood,
  rankSights,
  readSurvey,
  visitStops,
} from "./places";
import { fallback, isAbout, storySource } from "./script";

const aboutArea = v.union(
  v.object({ text: v.string(), source: sourceRef }),
  v.null(),
);

export const locateArea = internalAction({
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }): Promise<null> => {
    if (await ctx.runQuery(internal.walks.areaFor, { key })) return null;
    const place = await locate(key);
    if (!place) throw new Error(`${key} is not a neighbourhood or city`);
    await ctx.runMutation(internal.walks.saveArea, { key, ...place });
    return null;
  },
});

async function areaOf(ctx: ActionCtx, key: string): Promise<Doc<"areas">> {
  const area: Doc<"areas"> | null = await ctx.runQuery(internal.walks.areaFor, {
    key,
  });
  if (!area) throw new Error(`Area ${key} is missing`);
  return area;
}

/** Reads the maps and guidebooks, ranks what they hold, and saves the lists. */
async function survey(ctx: ActionCtx, area: Doc<"areas">) {
  const center = area.center as LngLat;
  const none: Guidebook = { listings: [], intro: null };
  const [elements, guidebook] = await Promise.all([
    readMap(overpassQuery(center)),
    readGuidebook(area.name, area.city).catch((error: unknown) => {
      console.warn(`Guidebook unavailable: ${String(error)}`);
      return none;
    }),
  ]);
  const { nearby, candidates } = readSurvey(
    elements,
    center,
    area.key,
    new Date().toISOString(),
  );
  const fame = await readFame(candidates.map((c) => c.wikidata)).catch(
    (error: unknown) => {
      console.warn(`Wikidata unavailable: ${String(error)}`);
      return new Map<string, never>();
    },
  );
  const sights = rankSights(candidates, fame, guidebook.listings, center);
  const lists: Nearby = {
    ...nearby,
    sights,
    food: rankFood(nearby.food, guidebook.listings, center),
  };

  // The area itself and its sights, in one request.
  const own = area.city
    ? [area.name, `${area.name}, ${area.city}`]
    : [area.name];
  const articles = await readArticles([
    ...new Set([...own, ...sights.flatMap((s) => s.article ?? [])]),
  ]);
  const photos = await readPhotos(
    sights.flatMap((s) => {
      const file = s.article && articles.get(s.article)?.image;
      return file ? [{ key: s.key, file, alt: s.name }] : [];
    }),
  ).catch(() => new Map<string, never>());

  lists.sights = sights.map((spot): Spot => {
    const article = spot.article ? articles.get(spot.article) : undefined;
    const media = photos.get(spot.key);
    const listed = spot.source.publisher === "Wikivoyage";
    return {
      ...spot,
      ...(media ? { media } : {}),
      ...(article && !listed
        ? { note: fallback(article.text, 220), source: article.source }
        : {}),
    };
  });
  await ctx.runMutation(internal.walks.savePart, {
    key: area.key,
    nearby: lists,
  });
  return { lists, articles, guidebook };
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** What is known about an everyday stop, as sentences the writer can use. */
function everydayFacts(spot: Spot, nearby: Nearby): string {
  const { counts, lines, stops } = nearby;
  const facts = [
    `${spot.name} is a ${spot.what.toLowerCase()}, ${plural(spot.minutes, "minute")} on foot from the middle of the area.`,
  ];
  if (spot.hours) facts.push(`Opening hours: ${spot.hours}.`);
  if (spot.price) facts.push(`Price: ${spot.price}.`);
  if (spot.note) facts.push(spot.note);
  const reach = "within about a fifteen-minute walk";
  if (spot.what === "Supermarket" || spot.what === "Convenience shop") {
    facts.push(
      `There are ${plural(counts.supermarkets, "supermarket")} ${reach}, and ${plural(counts.otherGroceries, "smaller food shop")} such as bakeries, greengrocers and convenience shops.`,
    );
  } else if (spot.kind === "grocery") {
    facts.push(
      `There are ${plural(counts.otherGroceries, "small food shop")} ${reach}.`,
    );
  } else if (spot.kind === "pharmacy") {
    facts.push(
      `There ${counts.pharmacies === 1 ? "is" : "are"} ${plural(counts.pharmacies, "pharmacy", "pharmacies")} ${reach}.`,
    );
  } else if (spot.kind === "cafe" || spot.kind === "food") {
    facts.push(
      `There are ${plural(counts.cafes, "café")} and ${plural(counts.restaurants, "restaurant")} ${reach}.`,
    );
  } else if (spot.kind === "park") {
    facts.push(
      `There ${counts.parks === 1 ? "is" : "are"} ${plural(counts.parks, "park")} ${reach}.`,
    );
  } else if (spot.kind === "station") {
    for (const mode of ["metro", "train", "tram", "bus"] as const) {
      const names = lines.filter((l) => l.mode === mode).map((l) => l.name);
      if (names.length > 0) {
        facts.push(
          `${mode === "bus" ? "Bus" : `${mode.charAt(0).toUpperCase()}${mode.slice(1)}`} lines in this area: ${names.slice(0, 8).join(", ")}${names.length > 8 ? ` and ${names.length - 8} more` : ""}.`,
        );
      }
    }
    const others = stops.filter(
      (s) => s.key !== spot.key && s.what !== "Bus stop",
    );
    if (others.length > 0) {
      facts.push(
        `Other stops nearby: ${others
          .slice(0, 3)
          .map((s) => `${s.name}, ${plural(s.minutes, "minute")} away`)
          .join("; ")}.`,
      );
    }
  }
  return facts.join(" ");
}

export const surveyArea = internalAction({
  args: { key: v.string(), kind: walkKind },
  returns: v.object({
    stops: v.array(stopEvidence),
    route: v.array(lngLat),
    distance: v.number(),
    about: aboutArea,
  }),
  handler: async (ctx, { key, kind }) => {
    const area = await areaOf(ctx, key);
    let nearby: Nearby;
    let articles: Map<string, Article>;
    let about: { text: string; source: Article["source"] } | null = null;

    const fresh =
      area.nearby && Date.now() - (area.surveyedAt ?? 0) < SURVEY_FRESH_MS;
    const own = area.city
      ? [`${area.name}, ${area.city}`, area.name]
      : [area.name];
    if (fresh) {
      nearby = area.nearby as Nearby;
      articles = await readArticles([
        ...own,
        ...nearby.sights.flatMap((s) => s.article ?? []),
      ]);
    } else {
      const found = await survey(ctx, area);
      nearby = found.lists;
      articles = found.articles;
      about = found.guidebook.intro;
    }
    const article = own
      .map((title) => articles.get(title))
      .find((a) => a && isAbout(a.text, area.city, area.country));
    if (article) {
      about = { text: storySource(article.text, 900), source: article.source };
    }

    const storyOf = (spot: Spot) => {
      const text = spot.article && articles.get(spot.article)?.text;
      return text && text.length >= 350 ? text : null;
    };
    const chosen =
      kind === "visit"
        ? visitStops(
            nearby,
            (s) =>
              storyOf(s) !== null ||
              (s.source.publisher === "Wikivoyage" &&
                (s.note?.length ?? 0) >= 60),
          )
        : moveStops(nearby);
    if (chosen.length < 3) {
      throw new Error("Too little is mapped here for a walk");
    }

    // A mover arrives by public transport, so that walk starts at the station.
    const station = chosen.find((s) => s.kind === "station");
    const ordered = station
      ? [
          station,
          ...shortestOrder(
            chosen.filter((s) => s !== station),
            station.coordinates,
          ),
        ]
      : shortestOrder(chosen);

    const points = ordered.map((s) => s.coordinates);
    const straight = points.slice(1).map((to, i) => ({
      metres: Math.round(metresBetween(points[i], to) * 1.3),
      minutes: walkMinutes(points[i], to),
    }));
    const path = await footRoute(points).catch(() => ({
      line: points,
      legs: straight,
    }));

    return {
      stops: ordered.map((spot, i) => {
        const story = storyOf(spot);
        const source = spot.article && articles.get(spot.article)?.source;
        const text = story
          ? [
              storySource(story, kind === "visit" ? 1500 : 800),
              spot.source.publisher === "Wikivoyage" ? spot.note : "",
              spot.hours ? `Opening hours: ${spot.hours}.` : "",
            ]
              .filter(Boolean)
              .join(" ")
          : everydayFacts(spot, nearby);
        const sources = [
          ...(story && source ? [source] : []),
          ...(!story || spot.source.publisher === "Wikivoyage"
            ? [spot.source]
            : []),
        ];
        const { media, ...rest } = spot;
        return {
          spot: rest,
          minutesFromLast: i === 0 ? 0 : path.legs[i - 1].minutes,
          text,
          sources,
          ...(media ? { media } : {}),
        };
      }),
      route: path.line,
      distance: path.legs.reduce((sum, leg) => sum + leg.metres, 0),
      about,
    };
  },
});

/**
 * A plain Wednesday at least a week ahead. The days around Christmas and New
 * Year run on holiday timetables, which would misstate an ordinary commute.
 */
export function ordinaryDay(timezone: string, now: number): string {
  let date = addDays(localDate(timezone, now), 7);
  while (
    !/^W/.test(dateParts(date).weekday) ||
    /-(12-(1[89]|2\d|3\d)|01-0[1-5])$/.test(date)
  ) {
    date = addDays(date, 1);
  }
  return date;
}

/** From the airport, and into the centre on a weekday morning. */
export const planArrival = internalAction({
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }): Promise<null> => {
    const area = await areaOf(ctx, key);
    if (area.arrival?.fromAirport || area.arrival?.toCentre) return null;
    const here = { name: area.name, at: area.center as LngLat };
    const day = ordinaryDay(area.timezone, Date.now());
    const result: Arrival = { fromAirport: null, toCentre: null };

    const airport = nearestAirport(here.at);
    if (airport) {
      try {
        const door = await airportDoor(airport.at).catch(() => airport.at);
        result.fromAirport = await planJourney(
          { name: airport.name, at: door },
          here,
          zonedTime(day, 10, area.timezone),
        );
      } catch (error) {
        console.warn(`Airport journey unavailable: ${String(error)}`);
      }
    }
    if (area.city) {
      try {
        const centre = await cityCentre(area.city, here.at);
        if (centre && metresBetween(centre, here.at) > 1200) {
          result.toCentre = await planJourney(
            here,
            { name: `the centre of ${area.city}`, at: centre },
            zonedTime(day, 8.5, area.timezone),
          );
        }
      } catch (error) {
        console.warn(`Centre journey unavailable: ${String(error)}`);
      }
    }
    await ctx.runMutation(internal.walks.savePart, { key, arrival: result });
    return null;
  },
});

/** Refreshed at most daily; exchange rates move, purchasing power does not. */
export const refreshEconomies = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    const age: number | null = await ctx.runQuery(
      internal.walks.economiesAge,
      {},
    );
    if (age !== null && age < DAY_MS) return null;
    try {
      const list = await readEconomies();
      if (list.length > 50) {
        await ctx.runMutation(internal.walks.saveEconomies, { list });
      }
    } catch (error) {
      console.warn(`Prices unavailable: ${String(error)}`);
    }
    return null;
  },
});
