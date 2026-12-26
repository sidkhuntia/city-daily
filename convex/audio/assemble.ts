"use node";
/**
 * Mixes cached narration and human recordings into one MP3 per mode and
 * computes the absolute timing of every segment and word.
 */
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, type ActionCtx } from "../_generated/server";
import { resolveScript, type ResolvedLine } from "../lib/script";
import { editionScript, track, type TrackDoc } from "../schema";
import { nameExcerpt } from "./excerpt";
import { speechHash } from "./hash";
import { encodeMp3 } from "./mp3";
import { parseWav, pcmFromBytes } from "./pcm";
import { buildTimeline, type LineAudio } from "./timeline";

async function fileBytes(ctx: ActionCtx, storageId: Id<"_storage">) {
  const blob = await ctx.storage.get(storageId);
  if (!blob) throw new Error(`File ${storageId} is missing from storage`);
  return new Uint8Array(await blob.arrayBuffer());
}

export const assemble = internalAction({
  args: {
    citySlug: v.string(),
    localDate: v.string(),
    script: editionScript,
  },
  returns: v.array(track),
  handler: async (
    ctx,
    { citySlug, localDate, script },
  ): Promise<TrackDoc[]> => {
    const catalog = await ctx.runQuery(internal.catalog.load, {
      citySlug,
      localDate,
    });

    const audioOf = async (line: ResolvedLine): Promise<LineAudio> => {
      const { chapter, speaker } = line;
      if (line.clipKey) {
        const clip = catalog.clips.find((c) => c.key === line.clipKey);
        if (!clip?.transcriptId) {
          throw new Error(`Recording ${line.clipKey} is not transcribed`);
        }
        const wav = parseWav(await fileBytes(ctx, clip.storageId));
        return { chapter, speaker, ...nameExcerpt(wav, clip) };
      }
      const hash = await speechHash(catalog.city.voiceId, line.text);
      const [cached] = await ctx.runQuery(internal.audio.speechCache.lookup, {
        hashes: [hash],
      });
      if (!cached) throw new Error(`Line not narrated yet: "${line.text}"`);
      const pcm = pcmFromBytes(await fileBytes(ctx, cached.storageId));
      return { chapter, speaker, pcm, words: cached.words };
    };

    const tracks: TrackDoc[] = [];
    for (const mode of ["discover", "today"] as const) {
      const { lines, problems } = resolveScript(script[mode], catalog);
      if (problems.length > 0) throw new Error(problems.join("; "));

      const audio: Array<LineAudio & { text?: string }> = [];
      for (const line of lines) audio.push(await audioOf(line));
      const { pcm, placed, durationMs } = buildTimeline(audio);

      const audioStorageId = await ctx.storage.store(
        new Blob([encodeMp3(pcm)], { type: "audio/mpeg" }),
      );
      tracks.push({
        mode,
        audioStorageId,
        durationMs,
        segments: lines.map((line, i) => ({
          ...line,
          // A recording is captioned with only the part that is played.
          text: audio[i].text ?? line.text,
          id: `${mode}-${i + 1}`,
          ...placed[i],
        })),
      });
    }
    return tracks;
  },
});
