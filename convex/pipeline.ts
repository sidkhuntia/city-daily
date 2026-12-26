/**
 * The durable edition pipeline:
 * gather sources → Mastra editorial → narrate → assemble → validate/publish.
 * Curated editions enter at "narrate" with a hand-verified script.
 */
import { WorkflowManager } from "@convex-dev/workflow";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { publication, type Publication } from "./editions";
import { editionScript, type EditionScript } from "./schema";

const workflow = new WorkflowManager(components.workflow, {
  workpoolOptions: {
    maxParallelism: 3,
    retryActionsByDefault: true,
    defaultRetryBehavior: { maxAttempts: 3, initialBackoffMs: 15_000, base: 2 },
  },
});

/** Long enough for a per-minute token allowance to refill. */
const LLM_RETRY = { maxAttempts: 3, initialBackoffMs: 70_000, base: 2 };

export const edition = workflow
  .define({
    args: {
      jobId: v.id("jobs"),
      citySlug: v.string(),
      localDate: v.string(),
      curated: v.optional(editionScript),
      force: v.optional(v.boolean()),
    },
    returns: publication,
  })
  .handler(async (step, args): Promise<Publication> => {
    const { jobId, citySlug, localDate } = args;
    const at = async (name: string) => {
      await step.runMutation(
        internal.jobs.progress,
        { jobId, step: name },
        { inline: true },
      );
    };

    let script: EditionScript;
    if (args.curated) {
      script = args.curated;
    } else {
      await at("gathering sources");
      try {
        await step.runAction(internal.weather.refreshCity, { citySlug });
      } catch (error) {
        // The briefing can go out without a forecast line.
        console.warn("Weather unavailable", error);
      }
      const documents = await step.runAction(internal.sources.gather.gather, {
        citySlug,
      });
      await at("editing");
      script = await step.runAction(
        internal.editorial.run.writeEdition,
        { citySlug, localDate, documents },
        { retry: LLM_RETRY },
      );
    }

    await at("narrating");
    await step.runAction(internal.audio.transcribe.transcribeClips, {
      citySlug,
    });
    await step.runAction(
      internal.audio.speech.synthesizeScript,
      { citySlug, localDate, script },
      { retry: LLM_RETRY },
    );

    await at("assembling audio");
    const tracks = await step.runAction(internal.audio.assemble.assemble, {
      citySlug,
      localDate,
      script,
    });

    await at("publishing");
    return await step.runMutation(internal.editions.publish, {
      citySlug,
      localDate,
      origin: args.curated ? "curated" : "generated",
      teaser: script.teaser,
      tracks,
      ...(args.force ? { force: true } : {}),
    });
  });
