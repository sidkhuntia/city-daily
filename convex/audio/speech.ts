"use node";
/**
 * Host narration from AssemblyAI streaming text-to-speech, with word
 * boundaries. Only lines missing from the cache are synthesised, all over one
 * session because the free plan limits new sessions per minute.
 */
import { AssemblyAI, type TtsWordBoundariesEvent } from "assemblyai";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { env, internalAction, type ActionCtx } from "../_generated/server";
import { resolveScript } from "../lib/script";
import { rateLimiter } from "../limits";
import { editionScript } from "../schema";
import { speechHash } from "./hash";
import { SAMPLE_RATE, pcmFromBytes, samplesToMs } from "./pcm";

const PROVIDER = "assemblyai";

interface Line {
  hash: string;
  text: string;
}

async function synthesize(ctx: ActionCtx, voiceId: string, lines: Line[]) {
  if (!env.ASSEMBLYAI_API_KEY) {
    throw new Error(
      `ASSEMBLYAI_API_KEY is not set: cannot narrate ${lines.length} new lines`,
    );
  }
  await rateLimiter.limit(ctx, "ttsSessions", { throws: true });

  const client = new AssemblyAI({ apiKey: env.ASSEMBLYAI_API_KEY });
  const session = client.tts.session({
    voiceId,
    sampleRate: SAMPLE_RATE,
    encoding: "pcm_s16le",
    wordBoundaries: true,
  });
  const boundaries = new Map<number, TtsWordBoundariesEvent>();
  session.on("wordBoundaries", (event) => {
    boundaries.set(event.flush_id, event);
  });

  const audio: Uint8Array[] = [];
  const begin = await session.connect();
  try {
    if (begin.configuration.word_boundaries !== true) {
      throw new Error("AssemblyAI cannot time words for this session");
    }
    // Requests are numbered in order from 0, which is how timings match up.
    for (const line of lines) {
      const chunks: Uint8Array[] = [];
      for await (const chunk of session.speak(line.text)) chunks.push(chunk);
      audio.push(Buffer.concat(chunks));
    }
  } finally {
    // Terminate waits for any word boundaries still on the way.
    await session.close();
  }

  const untimed: string[] = [];
  for (const [index, line] of lines.entries()) {
    const timing = boundaries.get(index);
    if (!timing || audio[index].byteLength === 0) {
      untimed.push(line.text);
      continue;
    }
    const storageId = await ctx.storage.store(
      new Blob([new Uint8Array(audio[index])], { type: "audio/L16" }),
    );
    await ctx.runMutation(internal.audio.speechCache.save, {
      hash: line.hash,
      voiceId,
      text: line.text,
      storageId,
      sampleRate: SAMPLE_RATE,
      durationMs: samplesToMs(pcmFromBytes(audio[index]).length),
      words: timing.words.map((w) => ({
        text: w.word,
        startMs: w.start - timing.audio_start_ms,
        endMs: w.end - timing.audio_start_ms,
      })),
      provider: PROVIDER,
    });
  }
  // Never guess timings: what succeeded is cached, so a retry redoes only these.
  if (untimed.length > 0) {
    throw new Error(`No word timings for: ${untimed.join(" | ")}`);
  }
}

/** Makes sure every text is in the narration cache, and returns its rows. */
export async function narrate(
  ctx: ActionCtx,
  voiceId: string,
  texts: string[],
): Promise<{ rows: Doc<"speech">[]; synthesized: number }> {
  const wanted: Line[] = await Promise.all(
    [...new Set(texts)].map(async (text) => ({
      text,
      hash: await speechHash(voiceId, text),
    })),
  );
  const lookup = async (): Promise<Doc<"speech">[]> =>
    await ctx.runQuery(internal.audio.speechCache.lookup, {
      hashes: wanted.map((l) => l.hash),
    });

  const cached = await lookup();
  await ctx.runMutation(internal.audio.speechCache.touch, {
    ids: cached.map((row) => row._id),
  });
  const known = new Set(cached.map((row) => row.hash));
  const missing = wanted.filter((l) => !known.has(l.hash));
  if (missing.length === 0) return { rows: cached, synthesized: 0 };
  await synthesize(ctx, voiceId, missing);
  return { rows: await lookup(), synthesized: missing.length };
}

export const synthesizeScript = internalAction({
  args: {
    citySlug: v.string(),
    localDate: v.string(),
    script: editionScript,
  },
  returns: v.object({ synthesized: v.number(), cached: v.number() }),
  handler: async (
    ctx,
    { citySlug, localDate, script },
  ): Promise<{ synthesized: number; cached: number }> => {
    const catalog = await ctx.runQuery(internal.catalog.load, {
      citySlug,
      localDate,
    });
    const { lines, problems } = resolveScript(
      [...script.discover, ...script.today],
      catalog,
    );
    if (problems.length > 0) throw new Error(problems.join("; "));

    const texts = lines.filter((l) => l.speaker === "host").map((l) => l.text);
    const { rows, synthesized } = await narrate(
      ctx,
      catalog.city.voiceId,
      texts,
    );
    return { synthesized, cached: rows.length - synthesized };
  },
});
