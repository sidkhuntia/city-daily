/**
 * A short-lived AssemblyAI streaming token, so the browser can send the
 * microphone straight to speech-to-text without ever seeing the API key.
 */
import { ConvexError, v } from "convex/values";
import { action, env } from "./_generated/server";
import { rateLimiter } from "./limits";

/** A spoken question is a few seconds; 60 is the shortest AssemblyAI allows. */
const SESSION_SECONDS = 60;

export const token = action({
  args: { sessionId: v.string() },
  returns: v.string(),
  handler: async (ctx, { sessionId }): Promise<string> => {
    if (!env.ASSEMBLYAI_API_KEY) {
      throw new ConvexError("Voice isn’t set up. Type your question instead.");
    }
    const visitor = await rateLimiter.limit(ctx, "asksPerVisitor", {
      key: `voice:${sessionId.slice(0, 64)}`,
    });
    const everyone = visitor.ok
      ? await rateLimiter.limit(ctx, "voiceTokens")
      : visitor;
    if (!everyone.ok) {
      throw new ConvexError("Voice is busy. Type your question instead.");
    }
    const params = new URLSearchParams({
      expires_in_seconds: "60",
      max_session_duration_seconds: String(SESSION_SECONDS),
    });
    const response = await fetch(
      `https://streaming.assemblyai.com/v3/token?${params}`,
      { headers: { Authorization: env.ASSEMBLYAI_API_KEY } },
    );
    if (!response.ok) {
      throw new Error(`AssemblyAI token request: ${response.status}`);
    }
    return ((await response.json()) as { token: string }).token;
  },
});
