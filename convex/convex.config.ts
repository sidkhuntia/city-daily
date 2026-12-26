import { defineApp } from "convex/server";
import { v } from "convex/values";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import workflow from "@convex-dev/workflow/convex.config.js";

const app = defineApp({
  env: {
    FIRECRAWL_API_KEY: v.optional(v.string()),
    ASSEMBLYAI_API_KEY: v.optional(v.string()),
    GROQ_API_KEY: v.optional(v.string()),
    GOOGLE_GENERATIVE_AI_API_KEY: v.optional(v.string()),
    /** Overrides the default model id of whichever LLM provider is active. */
    EDITORIAL_MODEL: v.optional(v.string()),
    SENTRY_DSN: v.optional(v.string()),
  },
});

app.use(rateLimiter);
app.use(workflow);

export default app;
