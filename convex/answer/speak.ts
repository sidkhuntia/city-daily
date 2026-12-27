"use node";
/** Reads an answer aloud in the briefing host's voice, once per question. */
import { AssemblyAI } from "assemblyai";
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import { action, env } from "../_generated/server";
import { encodeMp3 } from "../audio/mp3";
import { SAMPLE_RATE, pcmFromBytes } from "../audio/pcm";
import { rateLimiter } from "../limits";

const VOICE = "aai-nancy";
const BUSY = "The host is busy. Try again in a minute.";

export const speak = action({
  args: { sessionId: v.string(), questionId: v.id("questions") },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const text = await ctx.runQuery(internal.ask.unspoken, args);
    if (text === null) return null;
    if (!env.ASSEMBLYAI_API_KEY) throw new ConvexError(BUSY);
    for (const limit of ["spokenAnswers", "ttsSessions"] as const) {
      if (!(await rateLimiter.limit(ctx, limit)).ok) {
        throw new ConvexError(BUSY);
      }
    }

    const client = new AssemblyAI({ apiKey: env.ASSEMBLYAI_API_KEY });
    const session = client.tts.session({
      voiceId: VOICE,
      sampleRate: SAMPLE_RATE,
      encoding: "pcm_s16le",
    });
    const chunks: Uint8Array[] = [];
    await session.connect();
    try {
      for await (const chunk of session.speak(text)) chunks.push(chunk);
    } finally {
      await session.close();
    }
    const pcm = pcmFromBytes(Buffer.concat(chunks));
    if (pcm.length === 0) throw new Error("AssemblyAI returned no audio");

    const storageId = await ctx.storage.store(
      new Blob([encodeMp3(pcm)], { type: "audio/mpeg" }),
    );
    await ctx.runMutation(internal.ask.saveSpeech, {
      questionId: args.questionId,
      storageId,
    });
    return null;
  },
});
