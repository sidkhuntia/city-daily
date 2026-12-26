"use node";
/**
 * AssemblyAI speech-to-text on each human recording, once: its words become
 * the captions and locate the place name for the replay button.
 */
import { AssemblyAI } from "assemblyai";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { env, internalAction } from "../_generated/server";
import { rateLimiter } from "../limits";
import { findNameSpan } from "./nameSpan";
import { parseWav, samplesToMs } from "./pcm";

const SPEECH_MODELS = ["assemblyai-stt-3-7", "universal-2"];

export const transcribeClips = internalAction({
  args: { citySlug: v.string() },
  returns: v.number(),
  handler: async (ctx, { citySlug }): Promise<number> => {
    const clips: Doc<"clips">[] = await ctx.runQuery(
      internal.audio.clips.untranscribed,
      {
        citySlug,
      },
    );
    if (clips.length === 0) return 0;
    if (!env.ASSEMBLYAI_API_KEY) {
      throw new Error(
        `ASSEMBLYAI_API_KEY is not set: cannot transcribe ${clips.length} recordings`,
      );
    }
    const client = new AssemblyAI({ apiKey: env.ASSEMBLYAI_API_KEY });

    for (const clip of clips) {
      const blob = await ctx.storage.get(clip.storageId);
      if (!blob) throw new Error(`Recording ${clip.key} is not in storage`);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const durationMs = samplesToMs(parseWav(bytes).length);

      await rateLimiter.limit(ctx, "transcriptions", { throws: true });
      const result = await client.transcripts.transcribe({
        audio: Buffer.from(bytes),
        speech_models: SPEECH_MODELS,
        language_code: "en",
        // The place names are exactly the rare words a model would miss.
        keyterms_prompt: [clip.place],
      });
      if (result.status === "error" || !result.text || !result.words?.length) {
        throw new Error(
          `AssemblyAI could not transcribe ${clip.key}: ${result.error ?? "no words heard"}`,
        );
      }

      const words = result.words.map((w) => ({
        text: w.text,
        startMs: w.start,
        endMs: Math.min(w.end, durationMs),
      }));
      await ctx.runMutation(internal.audio.clips.saveTranscript, {
        clipId: clip._id,
        storageId: clip.storageId,
        transcriptId: result.id,
        transcript: result.text,
        words,
        durationMs,
        ...findNameSpan(words, clip.place, durationMs),
      });
    }
    return clips.length;
  },
});
