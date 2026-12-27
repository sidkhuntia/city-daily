/**
 * One job row per city, type and local date. It is the idempotency key, the
 * progress indicator and the record of what went wrong.
 */
import { start, vResultValidator, vWorkflowId } from "@convex-dev/workflow";
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { cityBySlug } from "./catalog";
import type { Publication } from "./editions";
import { localDate, localHour } from "./lib/time";
import { rateLimiter } from "./limits";
import { jobType, type EditionScript } from "./schema";

export const MAX_ATTEMPTS = 3;
/** A run that has not finished by now is presumed lost and may be replaced. */
const STALE_MS = 45 * 60 * 1000;
/** Local hours in which the morning edition is started (and retried). */
const MORNING = { from: 6, to: 9 };
const STAGGER_MS = 3 * 60 * 1000;

export const started = v.object({
  started: v.boolean(),
  jobId: v.union(v.id("jobs"), v.null()),
  reason: v.union(v.string(), v.null()),
});
export type Started = Infer<typeof started>;

async function findJob(
  ctx: MutationCtx,
  citySlug: string,
  type: Infer<typeof jobType>,
  date: string,
) {
  return await ctx.db
    .query("jobs")
    .withIndex("by_city_type_date", (q) =>
      q.eq("citySlug", citySlug).eq("type", type).eq("localDate", date),
    )
    .unique();
}

/** Why a run may not start now, or null when it may. */
function refusal(
  job: { status: string; attempts: number; startedAt: number } | null,
  type: Infer<typeof jobType>,
  force: boolean,
): string | null {
  if (!job) return null;
  const busy = job.status === "queued" || job.status === "running";
  if (busy && Date.now() - job.startedAt < STALE_MS) return "already running";
  // Re-seeding is a deliberate rebuild; scheduled runs are once per day.
  if (force || type === "curated") return null;
  if (job.status === "succeeded") return "already published today";
  if (job.attempts >= MAX_ATTEMPTS) return "out of attempts for today";
  return null;
}

export async function startJob(
  ctx: MutationCtx,
  args: {
    citySlug: string;
    type: Infer<typeof jobType>;
    localDate: string;
    curated?: EditionScript;
    force?: boolean;
  },
): Promise<Started> {
  const { citySlug, type, curated, force = false } = args;
  const job = await findJob(ctx, citySlug, type, args.localDate);
  const reason = refusal(job, type, force);
  if (reason) return { started: false, jobId: job?._id ?? null, reason };

  if (type === "edition") {
    const { ok } = await rateLimiter.limit(ctx, "editions");
    if (!ok) {
      return {
        started: false,
        jobId: job?._id ?? null,
        reason: "daily edition limit reached",
      };
    }
  }

  const fresh = {
    status: "queued" as const,
    step: "queued",
    attempts: (job?.attempts ?? 0) + 1,
    startedAt: Date.now(),
  };
  let jobId: Id<"jobs">;
  if (job) {
    jobId = job._id;
    await ctx.db.replace("jobs", jobId, {
      citySlug,
      type,
      localDate: args.localDate,
      ...fresh,
    });
  } else {
    jobId = await ctx.db.insert("jobs", {
      citySlug,
      type,
      localDate: args.localDate,
      ...fresh,
    });
  }

  const workflowId = await start(
    ctx,
    internal.pipeline.edition,
    {
      jobId,
      citySlug,
      localDate: args.localDate,
      ...(curated ? { curated } : {}),
      ...(force ? { force } : {}),
    },
    {
      onComplete: internal.jobs.finished,
      context: { jobId },
      startAsync: true,
    },
  );
  await ctx.db.patch("jobs", jobId, { workflowId });
  return { started: true, jobId, reason: null };
}

/** Starts today's edition for one city. Also the manual trigger from the CLI. */
export const startEdition = internalMutation({
  args: { citySlug: v.string(), force: v.optional(v.boolean()) },
  returns: started,
  handler: async (ctx, { citySlug, force }): Promise<Started> => {
    const city = await cityBySlug(ctx, citySlug);
    if (!city) throw new Error(`Unknown city "${citySlug}"`);
    return await startJob(ctx, {
      citySlug,
      type: "edition",
      localDate: localDate(city.timezone, Date.now()),
      force,
    });
  },
});

/** Hourly: starts the morning edition wherever it is morning and still needed. */
export const startDue = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const cities = await ctx.db
      .query("cities")
      .withIndex("by_active_and_order", (q) => q.eq("active", true))
      .take(20);

    let scheduled = 0;
    for (const city of cities) {
      const hour = localHour(city.timezone, now);
      if (hour < MORNING.from || hour >= MORNING.to) continue;
      const date = localDate(city.timezone, now);
      if (city.holdUntil && date <= city.holdUntil) continue;
      const job = await findJob(ctx, city.slug, "edition", date);
      if (refusal(job, "edition", false)) continue;
      // A later date already on air would only be skipped at publication.
      const live = await ctx.db
        .query("editions")
        .withIndex("by_city_and_status", (q) =>
          q.eq("citySlug", city.slug).eq("status", "published"),
        )
        .order("desc")
        .first();
      if (live && live.localDate > date) continue;
      // Staggered so cities do not compete for per-minute partner limits.
      await ctx.scheduler.runAfter(
        scheduled * STAGGER_MS,
        internal.jobs.startEdition,
        { citySlug: city.slug },
      );
      scheduled++;
    }
    return scheduled;
  },
});

export const progress = internalMutation({
  args: { jobId: v.id("jobs"), step: v.string() },
  returns: v.null(),
  handler: async (ctx, { jobId, step }) => {
    await ctx.db.patch("jobs", jobId, { status: "running", step });
    return null;
  },
});

/** Workflow completion: the job row records how the run ended. */
export const finished = internalMutation({
  args: {
    workflowId: vWorkflowId,
    result: vResultValidator,
    context: v.object({ jobId: v.id("jobs") }),
  },
  returns: v.null(),
  handler: async (ctx, { workflowId, result, context: { jobId } }) => {
    const job = await ctx.db.get("jobs", jobId);
    // A replaced run must not overwrite the status of its successor.
    if (!job || job.workflowId !== workflowId) return null;

    const outcome =
      result.kind === "success" ? (result.returnValue as Publication) : null;
    const error =
      result.kind === "failed"
        ? result.error
        : result.kind === "canceled"
          ? "canceled"
          : outcome?.status === "rejected"
            ? outcome.problems.join("; ")
            : undefined;

    await ctx.db.patch("jobs", jobId, {
      status: error === undefined ? "succeeded" : "failed",
      finishedAt: Date.now(),
      ...(error === undefined ? {} : { error: error.slice(0, 2000) }),
      ...(outcome?.editionId ? { editionId: outcome.editionId } : {}),
    });
    if (error !== undefined) {
      await ctx.scheduler.runAfter(0, internal.monitoring.report, {
        message: error.slice(0, 500),
        tags: { city: job.citySlug, step: job.step, type: job.type },
      });
    }
    return null;
  },
});

export const status = internalQuery({
  args: { jobId: v.id("jobs") },
  handler: async (ctx, { jobId }) => await ctx.db.get("jobs", jobId),
});
