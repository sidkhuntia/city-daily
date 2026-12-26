/** Ceilings that keep every partner inside its free tier. */
import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  /** Generated edition runs, retries included, across all cities. */
  editions: { kind: "fixed window", rate: 12, period: 24 * HOUR },
  /** Firecrawl's free plan is 1,000 credits a month, about 33 a day. */
  firecrawlCredits: { kind: "fixed window", rate: 32, period: 24 * HOUR },
  llmCalls: { kind: "fixed window", rate: 60, period: 24 * HOUR },
  /** AssemblyAI's free plan allows 5 new speech sessions a minute. */
  ttsSessions: { kind: "token bucket", rate: 4, period: MINUTE, capacity: 4 },
  transcriptions: { kind: "fixed window", rate: 30, period: 24 * HOUR },
});
