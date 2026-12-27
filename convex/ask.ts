/**
 * Visitors' questions. Anyone may ask; each browser reads back only its own
 * conversation, and rate limits keep the free tiers from running out.
 */
import { ConvexError, v } from "convex/values";
import { MAX_QUESTION, placeKey, type Question } from "../shared/ask";
import { internal } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import type { Briefing } from "./answer/brief";
import { cityBySlug, guideOf } from "./catalog";
import { rateLimiter } from "./limits";
import { sourceRef } from "./schema";

export const askPlace = v.union(
  v.object({ kind: v.literal("guide"), slug: v.string() }),
  v.object({
    kind: v.literal("place"),
    id: v.number(),
    name: v.string(),
    country: v.string(),
    timezone: v.string(),
    lat: v.number(),
    lng: v.number(),
  }),
);

/** An answer that has not arrived by now never will. */
const ANSWER_TIMEOUT_MS = 90_000;
const THREAD = 20;
const HISTORY = 2;
const SESSION = /^[\w-]{16,64}$/;

function isTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export const ask = mutation({
  args: { sessionId: v.string(), place: askPlace, text: v.string() },
  returns: v.id("questions"),
  handler: async (ctx, { sessionId, place, text }) => {
    const question = text.replace(/\s+/g, " ").trim();
    if (question.length < 3 || question.length > MAX_QUESTION) {
      throw new ConvexError(
        `Ask a question of 3 to ${MAX_QUESTION} characters.`,
      );
    }
    if (!SESSION.test(sessionId)) throw new ConvexError("Invalid session.");
    if (place.kind === "guide") {
      const city = await cityBySlug(ctx, place.slug);
      if (!city?.active) throw new ConvexError("Unknown city.");
    } else if (
      !Number.isSafeInteger(place.id) ||
      !place.name.trim() ||
      place.name.length > 80 ||
      place.country.length > 80 ||
      !isTimezone(place.timezone) ||
      !(Math.abs(place.lat) <= 90 && Math.abs(place.lng) <= 180)
    ) {
      throw new ConvexError("Unknown place.");
    }

    const visitor = await rateLimiter.limit(ctx, "asksPerVisitor", {
      key: sessionId,
    });
    if (!visitor.ok) {
      throw new ConvexError(
        "That's a lot of questions. Try again in a minute.",
      );
    }
    const everyone = await rateLimiter.limit(ctx, "asksPerDay");
    if (!everyone.ok) {
      throw new ConvexError(
        "Today's free questions are used up. Try again tomorrow.",
      );
    }

    const questionId = await ctx.db.insert("questions", {
      sessionId,
      placeKey: placeKey(place),
      text: question,
      status: "searching",
    });
    await ctx.scheduler.runAfter(0, internal.answer.desk.answer, {
      questionId,
      place,
    });
    await ctx.scheduler.runAfter(ANSWER_TIMEOUT_MS, internal.ask.fail, {
      questionId,
    });
    return questionId;
  },
});

export const thread = query({
  args: { sessionId: v.string(), placeKey: v.string() },
  handler: async (ctx, args): Promise<Question[]> => {
    if (!SESSION.test(args.sessionId)) return [];
    const rows = await ctx.db
      .query("questions")
      .withIndex("by_session_and_place", (q) =>
        q.eq("sessionId", args.sessionId).eq("placeKey", args.placeKey),
      )
      .order("desc")
      .take(THREAD);
    return await Promise.all(
      rows.reverse().map(async (row) => ({
        id: row._id,
        text: row.text,
        status: row.status,
        answer: row.answer ?? null,
        sources: row.sources ?? [],
        pinKeys: row.pinKeys ?? [],
        followUps: row.followUps ?? [],
        searched: row.searched ?? false,
        unchecked: row.unchecked ?? [],
        speechUrl: row.speechStorageId
          ? await ctx.storage.getUrl(row.speechStorageId)
          : null,
      })),
    );
  },
});

/** The question and everything already stored that may help answer it. */
export const context = internalQuery({
  args: { questionId: v.id("questions"), citySlug: v.optional(v.string()) },
  handler: async (ctx, { questionId, citySlug }) => {
    const question = await ctx.db.get("questions", questionId);
    if (!question) return null;
    const earlier = await ctx.db
      .query("questions")
      .withIndex("by_session_and_place", (q) =>
        q
          .eq("sessionId", question.sessionId)
          .eq("placeKey", question.placeKey)
          .lt("_creationTime", question._creationTime),
      )
      .order("desc")
      .take(HISTORY);
    const history = earlier
      .reverse()
      .flatMap((q) => (q.answer ? [{ text: q.text, answer: q.answer }] : []));

    let guide: Omit<Briefing, "history"> | null = null;
    let center: number[] | null = null;
    if (citySlug) {
      const city = await cityBySlug(ctx, citySlug);
      if (!city) return null;
      const { pins, cards } = await guideOf(ctx, citySlug);
      const edition = await ctx.db
        .query("editions")
        .withIndex("by_city_and_status", (q) =>
          q.eq("citySlug", citySlug).eq("status", "published"),
        )
        .order("desc")
        .first();
      const row = await ctx.db
        .query("weather")
        .withIndex("by_city", (q) => q.eq("citySlug", citySlug))
        .unique();
      let weather: Briefing["weather"] = null;
      if (row) {
        const { _id, _creationTime, citySlug: _slug, ...reading } = row;
        weather = reading;
      }
      center = city.center;
      guide = {
        cityName: city.name,
        country: city.country,
        timezone: city.timezone,
        pins: pins.map(({ key, name, description }) => ({
          key,
          name,
          description,
        })),
        cards: cards.map(({ title, summary, source }) => ({
          title,
          summary,
          source,
        })),
        stories: (edition?.stories ?? []).map(
          ({ headline, summary, impact, eventStart, eventEnd, source }) => ({
            headline,
            summary,
            impact,
            eventStart,
            eventEnd,
            source,
          }),
        ),
        weather,
      };
    }
    return { text: question.text, history, guide, center };
  },
});

export const writing = internalMutation({
  args: { questionId: v.id("questions"), searched: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { questionId, searched }) => {
    const question = await ctx.db.get("questions", questionId);
    if (question?.status !== "searching") return null;
    await ctx.db.patch("questions", questionId, {
      status: "writing",
      searched,
    });
    return null;
  },
});

export const finish = internalMutation({
  args: {
    questionId: v.id("questions"),
    answer: v.string(),
    sources: v.array(sourceRef),
    pinKeys: v.array(v.string()),
    followUps: v.array(v.string()),
    unchecked: v.array(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { questionId, ...result }) => {
    const question = await ctx.db.get("questions", questionId);
    if (!question || question.status === "answered") return null;
    await ctx.db.patch("questions", questionId, {
      status: "answered",
      ...result,
    });
    return null;
  },
});

export const fail = internalMutation({
  args: { questionId: v.id("questions") },
  returns: v.null(),
  handler: async (ctx, { questionId }) => {
    const question = await ctx.db.get("questions", questionId);
    if (!question || question.status === "answered") return null;
    await ctx.db.patch("questions", questionId, { status: "failed" });
    return null;
  },
});

/** The answer still to be read aloud, for the browser that asked. */
export const unspoken = internalQuery({
  args: { sessionId: v.string(), questionId: v.id("questions") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { sessionId, questionId }) => {
    const question = await ctx.db.get("questions", questionId);
    if (question?.sessionId !== sessionId || question.speechStorageId) {
      return null;
    }
    return question.answer ?? null;
  },
});

export const saveSpeech = internalMutation({
  args: { questionId: v.id("questions"), storageId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { questionId, storageId }) => {
    const question = await ctx.db.get("questions", questionId);
    if (!question || question.speechStorageId) {
      await ctx.storage.delete(storageId);
      return null;
    }
    await ctx.db.patch("questions", questionId, {
      speechStorageId: storageId,
    });
    return null;
  },
});
