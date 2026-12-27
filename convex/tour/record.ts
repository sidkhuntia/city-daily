"use node";
/** Records a walk with AssemblyAI and lays the lines end to end as one MP3. */
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { encodeMp3 } from "../audio/mp3";
import { pcmFromBytes } from "../audio/pcm";
import { narrate } from "../audio/speech";
import { buildTimeline, type LineAudio } from "../audio/timeline";
import { walkKind, walkLine } from "../schema";

const VOICE = { visit: "aai-nancy", move: "aai-nancy" };

export const recordWalk = internalAction({
  args: {
    key: v.string(),
    kind: walkKind,
    lines: v.array(walkLine),
    pinKeys: v.array(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { key, kind, lines, pinKeys }): Promise<null> => {
    const started = Date.now();
    const { rows } = await narrate(
      ctx,
      VOICE[kind],
      lines.map((l) => l.text),
    );
    const spoken = Date.now();
    const audio = await Promise.all(
      lines.map(async (line): Promise<LineAudio> => {
        const row = rows.find((r) => r.text === line.text);
        const file = row && (await ctx.storage.get(row.storageId));
        if (!file) throw new Error(`Not recorded: "${line.text.slice(0, 60)}"`);
        return {
          chapter: `stop:${line.stop}`,
          speaker: "host",
          pcm: pcmFromBytes(new Uint8Array(await file.arrayBuffer())),
          words: row.words,
        };
      }),
    );
    const { pcm, placed, durationMs } = buildTimeline(audio);
    const audioStorageId = await ctx.storage.store(
      new Blob([encodeMp3(pcm)], { type: "audio/mpeg" }),
    );
    console.log(
      `${key} ${kind}: ${Math.round(durationMs / 1000)} s of audio, spoken in ${spoken - started} ms, assembled in ${Date.now() - spoken} ms`,
    );
    await ctx.runMutation(internal.walks.saveTrack, {
      key,
      kind,
      audioStorageId,
      durationMs,
      segments: lines.map((line, i) => ({
        id: `${kind}-${i + 1}`,
        ...line,
        ...placed[i],
        ...(pinKeys[line.stop] ? { pinKey: pinKeys[line.stop] } : {}),
      })),
    });
    return null;
  },
});
