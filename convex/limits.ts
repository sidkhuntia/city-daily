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
  /** Visitor questions: per browser, and in total to stay inside Groq's day. */
  asksPerVisitor: {
    kind: "token bucket",
    rate: 4,
    period: MINUTE,
    capacity: 6,
  },
  asksPerDay: { kind: "fixed window", rate: 200, period: 24 * HOUR },
  /** A live search costs 2 Firecrawl credits, so at most 160 a day. */
  askSearches: { kind: "fixed window", rate: 80, period: 24 * HOUR },
  /**
   * New walks. Each costs up to three model calls and two or three minutes of
   * speech, and a mover's walk one web search.
   */
  walksPerVisitor: {
    kind: "token bucket",
    rate: 6,
    period: HOUR,
    capacity: 6,
  },
  walksPerDay: { kind: "fixed window", rate: 90, period: 24 * HOUR },
  /** Spoken questions and answers, on AssemblyAI's free credit. */
  voiceTokens: { kind: "fixed window", rate: 150, period: 24 * HOUR },
  spokenAnswers: { kind: "fixed window", rate: 80, period: 24 * HOUR },
});
