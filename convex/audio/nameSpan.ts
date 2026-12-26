/** Finds where a transcribed recording says the place name. */
import type { Word } from "../../shared/types";
import { editDistance, tokens } from "../lib/text";

const BEFORE_MS = 60;
const AFTER_MS = 140;
const MAX_MISMATCH = 0.34;

const letters = (value: string) =>
  tokens(value)
    .map((t) => (t === "saint" ? "st" : t))
    .join("");

export function findNameSpan(
  words: Word[],
  place: string,
  durationMs: number,
): { nameStartMs: number; nameEndMs: number } {
  const target = letters(place);
  const length = tokens(place).length;
  let best: { score: number; first: Word; last: Word } | null = null;

  // Speech-to-text may split or join the words of a name, so try nearby sizes.
  for (let size = 1; size <= length + 1; size++) {
    for (let i = 0; i + size <= words.length; i++) {
      const heard = letters(
        words
          .slice(i, i + size)
          .map((w) => w.text)
          .join(" "),
      );
      const score =
        editDistance(heard, target) / Math.max(heard.length, target.length, 1);
      if (!best || score < best.score) {
        best = { score, first: words[i], last: words[i + size - 1] };
      }
    }
  }

  // Unrecognised: playing the whole clip is always correct, just longer.
  if (!target || !best || best.score > MAX_MISMATCH) {
    return { nameStartMs: 0, nameEndMs: durationMs };
  }
  return {
    nameStartMs: Math.max(0, best.first.startMs - BEFORE_MS),
    nameEndMs: Math.min(durationMs, best.last.endMs + AFTER_MS),
  };
}
