"use node";
/**
 * Answers one question: searches the live web with Firecrawl, adds the city's
 * guide, today's stories and the forecast, and has a Mastra agent write it.
 */
import { Agent } from "@mastra/core/agent";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { env, internalAction } from "../_generated/server";
import { askPlace } from "../ask";
import { answerModels, type ModelChoice } from "../editorial/model";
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
  type Reply,
} from "./brief";

async function write(models: ModelChoice[], prompt: string): Promise<Reply> {
  const failures: string[] = [];
  for (const model of models) {
    try {
      const agent = new Agent({
        id: "answer-desk",
        name: "Answer desk",
        instructions: ANSWER_DESK,
        model,
      });
      const response = await agent.generate(prompt, {
        structuredOutput: { schema: reply, jsonPromptInjection: "auto" },
        modelSettings: {
          temperature: 0.2,
          maxOutputTokens: 1800,
          maxRetries: 0,
        },
        ...(model.modelId.startsWith("openai/gpt-oss")
          ? { providerOptions: { groq: { reasoningEffort: "low" } } }
          : {}),
      });
      return reply.parse(response.object);
    } catch (error) {
      // Usually a free-tier limit, which the next model does not share.
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`${model.modelId}: ${message}`);
      failures.push(`${model.modelId}: ${message}`);
    }
  }
  throw new Error(failures.join("; "));
}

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
        ...(place.kind === "guide" ? { citySlug: place.slug } : {}),
      });
      if (!context) return null;
      const now = Date.now();
      const { text, history, guide, center } = context;

      let briefing: Briefing;
      if (place.kind === "place") {
        briefing = {
          cityName: place.name,
          country: place.country,
          timezone: place.timezone,
          pins: [],
          cards: [],
          stories: [],
          weather: await forecast([place.lng, place.lat], place.timezone),
          history,
        };
      } else {
        if (!guide) return null;
        briefing = {
          ...guide,
          weather:
            guide.weather ??
            (center ? await forecast(center, guide.timezone) : null),
          history,
        };
      }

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
      const draft = await write(
        answerModels(env),
        answerPrompt(text, briefing, evidence, now),
      );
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
