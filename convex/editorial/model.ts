/**
 * Picks the LLM from whichever free-tier key is set. Ids checked against the
 * providers' docs on 2026-12-27; EDITORIAL_MODEL overrides them.
 */
export const DEFAULT_MODELS = {
  groq: "openai/gpt-oss-120b",
  google: "gemini-3.5-flash-lite",
};

export interface ModelChoice {
  providerId: "groq" | "google";
  modelId: string;
  apiKey: string;
}

export function chooseModel(env: {
  GROQ_API_KEY?: string;
  GOOGLE_GENERATIVE_AI_API_KEY?: string;
  EDITORIAL_MODEL?: string;
}): ModelChoice {
  const override = env.EDITORIAL_MODEL || undefined;
  if (env.GROQ_API_KEY) {
    return {
      providerId: "groq",
      modelId: override ?? DEFAULT_MODELS.groq,
      apiKey: env.GROQ_API_KEY,
    };
  }
  if (env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return {
      providerId: "google",
      modelId: override ?? DEFAULT_MODELS.google,
      apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
    };
  }
  throw new Error(
    "No LLM key. Set GROQ_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY with `npx convex env set`.",
  );
}

/** Groq's free tier allows 8,000 tokens a minute, so the editors take turns. */
export const pauseBetweenEditorsMs = (model: ModelChoice) =>
  model.providerId === "groq" ? 45_000 : 0;
