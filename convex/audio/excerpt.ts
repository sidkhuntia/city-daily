/**
 * The briefing plays only the place name out of a dataset sentence: the full
 * sentence sounds like transport advice, which it is not. The whole recording
 * stays available on demand.
 */
import type { Word } from "../../shared/types";
import { msToSamples } from "./pcm";

export function nameExcerpt(
  pcm: Int16Array,
  clip: { words: Word[]; nameStartMs: number; nameEndMs: number },
): { pcm: Int16Array; words: Word[]; text: string } {
  const { nameStartMs: from, nameEndMs: to } = clip;
  const words = clip.words
    .filter((w) => (w.startMs + w.endMs) / 2 >= from && w.startMs < to)
    .map((w) => ({
      text: w.text,
      startMs: Math.max(0, w.startMs - from),
      endMs: Math.min(to, w.endMs) - from,
    }));
  return {
    pcm: pcm.subarray(msToSamples(from), msToSamples(to)),
    words,
    text: words.map((w) => w.text).join(" "),
  };
}
