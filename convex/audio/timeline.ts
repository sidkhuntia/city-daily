/**
 * Lays spoken lines end to end with natural pauses and reports where every
 * segment and word lands on the finished track.
 */
import type { ChapterId, Word } from "../../shared/types";
import { normalizeLoudness } from "./loudness";
import { msToSamples, samplesToMs } from "./pcm";

/**
 * Samples the MP3 round trip adds before the audio starts (LAME encoder delay
 * 576 + decoder delay 529 at 24 kHz). Our stream carries no gapless header, so
 * players play the padding and every timing shifts by this much.
 */
export const MP3_DELAY_MS = 46;

export const PAUSE_MS = {
  lead: 200,
  line: 350,
  aroundLocal: 220,
  chapter: 650,
  tail: 500,
};

const SPEECH_PADDING = { beforeMs: 80, afterMs: 180 };

export interface LineAudio {
  chapter: ChapterId;
  speaker: "host" | "local";
  pcm: Int16Array;
  /** Relative to the start of `pcm`. */
  words: Word[];
}

export interface PlacedLine {
  startMs: number;
  endMs: number;
  words: Word[];
}

/** Cuts the dead air a synthesiser or field recording leaves around speech. */
function trim(line: LineAudio): { pcm: Int16Array; offsetMs: number } {
  const spoken = line.words.filter((w) => w.endMs > w.startMs);
  if (spoken.length === 0) return { pcm: line.pcm, offsetMs: 0 };
  const from = Math.max(
    0,
    msToSamples(spoken[0].startMs - SPEECH_PADDING.beforeMs),
  );
  const to = Math.min(
    line.pcm.length,
    msToSamples(spoken[spoken.length - 1].endMs + SPEECH_PADDING.afterMs),
  );
  return { pcm: line.pcm.subarray(from, to), offsetMs: samplesToMs(from) };
}

function pauseBetween(previous: LineAudio, next: LineAudio): number {
  if (previous.chapter !== next.chapter) return PAUSE_MS.chapter;
  if (previous.speaker === "local" || next.speaker === "local") {
    return PAUSE_MS.aroundLocal;
  }
  return PAUSE_MS.line;
}

function placeWords(
  words: Word[],
  offsetMs: number,
  startMs: number,
  endMs: number,
): Word[] {
  let floor = startMs;
  return words.map((w) => {
    const at = (ms: number) =>
      Math.min(endMs, Math.max(floor, startMs + Math.round(ms - offsetMs)));
    const start = at(w.startMs);
    const end = Math.max(start, at(w.endMs));
    floor = start;
    return { text: w.text, startMs: start, endMs: end };
  });
}

export function buildTimeline(lines: LineAudio[]): {
  pcm: Int16Array;
  placed: PlacedLine[];
  durationMs: number;
} {
  const chunks: { at: number; pcm: Int16Array }[] = [];
  const placed: PlacedLine[] = [];
  let cursor = msToSamples(PAUSE_MS.lead);

  lines.forEach((line, index) => {
    if (index > 0) {
      cursor += msToSamples(pauseBetween(lines[index - 1], line));
    }
    const trimmed = trim(line);
    const pcm = normalizeLoudness(trimmed.pcm);
    const startMs = samplesToMs(cursor) + MP3_DELAY_MS;
    const endMs = samplesToMs(cursor + pcm.length) + MP3_DELAY_MS;
    chunks.push({ at: cursor, pcm });
    placed.push({
      startMs,
      endMs,
      words: placeWords(line.words, trimmed.offsetMs, startMs, endMs),
    });
    cursor += pcm.length;
  });

  cursor += msToSamples(PAUSE_MS.tail);
  const pcm = new Int16Array(cursor);
  for (const chunk of chunks) pcm.set(chunk.pcm, chunk.at);
  return { pcm, placed, durationMs: samplesToMs(cursor) + MP3_DELAY_MS };
}
