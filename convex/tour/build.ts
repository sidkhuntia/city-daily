/**
 * The durable pipeline behind a walk:
 * locate → survey, journeys, prices and rent side by side → write → record.
 */
import { WorkflowManager } from "@convex-dev/workflow";
import { v } from "convex/values";
import { components, internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import { walkKind } from "../schema";

const workflow = new WorkflowManager(components.workflow, {
  workpoolOptions: {
    maxParallelism: 6,
    retryActionsByDefault: true,
    defaultRetryBehavior: { maxAttempts: 3, initialBackoffMs: 4_000, base: 3 },
  },
});

/** Long enough for a per-minute allowance to refill. */
const QUOTA_RETRY = { maxAttempts: 4, initialBackoffMs: 25_000, base: 2 };

export const walk = workflow
  .define({
    args: { key: v.string(), kind: walkKind },
    returns: v.null(),
  })
  .handler(async (step, { key, kind }): Promise<null> => {
    const at = async (status: "surveying" | "writing" | "recording") => {
      await step.runMutation(
        internal.walks.progress,
        { key, kind, status },
        { inline: true },
      );
    };
    try {
      await at("surveying");
      await step.runAction(internal.tour.survey.locateArea, { key });
      const move = kind === "move";
      const [found, residents] = await Promise.all([
        step.runAction(internal.tour.survey.surveyArea, { key, kind }),
        move ? step.runAction(internal.tour.writer.findResidents, { key }) : [],
        step.runAction(internal.tour.survey.planArrival, { key }),
        step.runAction(internal.tour.survey.refreshEconomies, {}),
        move ? step.runAction(internal.tour.writer.findRent, { key }) : null,
      ]);
      await at("writing");
      const lines = await step.runAction(
        internal.tour.writer.writeWalk,
        { key, kind, ...found, residents },
        { retry: QUOTA_RETRY },
      );
      await step.runAction(
        internal.tour.record.recordWalk,
        { key, kind, lines, pinKeys: found.stops.map((s) => s.spot.key) },
        { retry: QUOTA_RETRY },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await step.runMutation(internal.walks.fail, {
        key,
        kind,
        error: message,
      });
      await step.runAction(internal.monitoring.report, {
        message: `A walk failed: ${message.slice(0, 500)}`,
        tags: { feature: "walk", area: key, kind },
      });
    }
    return null;
  });

export const start = internalMutation({
  args: { key: v.string(), kind: walkKind },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    await workflow.start(ctx, internal.tour.build.walk, args);
    return null;
  },
});
