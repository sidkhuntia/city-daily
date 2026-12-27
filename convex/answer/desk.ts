"use node";
/**
 * Answers one question: searches the live web with Firecrawl, adds the city's
 * guide, today's stories and the forecast, and has a Mastra agent write it.
 */
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { env, internalAction } from "../_generated/server";
import { askPlace } from "../ask";
import { answerModels } from "../editorial/model";
import { consult } from "../lib/consult";
import { forecastUrl, parseForecast } from "../lib/weather";
import { createReader } from "../sources/firecrawl";
import {
  ANSWER_DESK,
  answerPrompt,
  buildEvidence,
  checkReply,
  reply,
  searchQuery,
  type Briefing,
} from "./brief";

/** The forecast for a place without a briefing; the answer survives without it. */
async function forecast(
  center: number[],
  timezone: string,
): Promise<Briefing["weather"]> {
  try {
    const response = await fetch(forecastUrl(center, timezone), {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    return parseForecast(await response.json(), new Date().toISOString());
  } catch {
    return null;
  }
}

export const answer = internalAction({
  args: { questionId: v.id("questions"), place: askPlace },
  returns: v.null(),
  handler: async (ctx, { questionId, place }): Promise<null> => {
    try {
      const context = await ctx.runQuery(internal.ask.context, {
        questionId,
        ...(place.kind === "guide"
          ? { citySlug: place.slug }
          : { areaKey: place.key }),
      });
      if (!context) return null;
      const now = Date.now();
      const { text, history, guide, center } = context;

      if (!guide) return null;
      const briefing: Briefing = {
        ...guide,
        weather:
          guide.weather ??
          (center ? await forecast(center, guide.timezone) : null),
        history,
      };

      // Without search the answer can still come from the guide and forecast.
      let found = null;
      try {
        found = await createReader(ctx).searchWeb(
          searchQuery(text, briefing, now),
        );
      } catch (error) {
        console.warn(`Search failed: ${String(error)}`);
      }
      await ctx.runMutation(internal.ask.writing, {
        questionId,
        searched: found !== null,
      });

      const evidence = buildEvidence(
        text,
        briefing,
        found?.hits ?? [],
        new Date(found?.retrievedAt ?? now).toISOString(),
      );
      const draft = await consult({
        id: "answer-desk",
        instructions: ANSWER_DESK,
        schema: reply,
        models: answerModels(env),
        prompt: answerPrompt(text, briefing, evidence, now),
      });
      await ctx.runMutation(internal.ask.finish, {
        questionId,
        ...checkReply(draft, text, briefing, evidence, now),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Question ${questionId} failed: ${message}`);
      await ctx.runMutation(internal.ask.fail, { questionId });
      await ctx.runAction(internal.monitoring.report, {
        message: `A visitor question failed: ${message.slice(0, 500)}`,
        tags: { feature: "ask" },
      });
    }
    return null;
  },
});
