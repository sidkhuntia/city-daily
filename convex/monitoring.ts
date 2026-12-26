/** Server-side pipeline failures go to Sentry when SENTRY_DSN is set. */
import { v } from "convex/values";
import { env, internalAction } from "./_generated/server";
import { sentryEnvelope } from "./lib/sentry";

export const report = internalAction({
  args: { message: v.string(), tags: v.record(v.string(), v.string()) },
  returns: v.null(),
  handler: async (_ctx, args) => {
    if (!env.SENTRY_DSN) return null;
    const { url, headers, body } = sentryEnvelope(
      env.SENTRY_DSN,
      args,
      crypto.randomUUID().replace(/-/g, ""),
      new Date().toISOString(),
    );
    const response = await fetch(url, { method: "POST", headers, body });
    if (!response.ok) console.warn(`Sentry answered ${response.status}`);
    return null;
  },
});
