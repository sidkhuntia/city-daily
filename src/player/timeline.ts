/**
 * Pure timeline logic: everything the player and captions derive from the audio
 * clock. No DOM, no state.
 */
import type { ChapterId, Segment, Track, Word } from "../../shared/types";

/** Captions lead the voice slightly, which reads as "in sync". */
export const CAPTION_LEAD_MS = 60;

/** "Previous" restarts the current chapter once this far into it. */
export const RESTART_CHAPTER_AFTER_MS = 3000;

/** Replaying this early in a sentence means "the one I just missed". */
export const PREVIOUS_SENTENCE_WINDOW_MS = 1000;

export function clampPosition(ms: number, durationMs: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.min(Math.max(0, ms), Math.max(0, durationMs));
}

/** Binary search: last item (sorted by startMs) that has started, or -1. */
export function lastStartedIndex(
  items: readonly { startMs: number }[],
  ms: number,
): number {
  let low = 0;
  let high = items.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (items[middle].startMs <= ms) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}

/**
 * The segment on screen at `ms`. A segment stays current through the silence
 * that follows it, and the first one covers any lead-in. -1 only when empty.
 */
export function segmentIndexAt(
  segments: readonly Segment[],
  ms: number,
): number {
  if (segments.length === 0) return -1;
  return Math.max(0, lastStartedIndex(segments, ms));
}

/** The last word started within a segment (held through pauses), or -1. */
export function wordIndexAt(segment: Segment | undefined, ms: number): number {
  return segment ? lastStartedIndex(segment.words, ms) : -1;
}

export function locate(
  track: Track,
  ms: number,
): { segmentIndex: number; wordIndex: number } {
  const segmentIndex = segmentIndexAt(track.segments, ms);
  return {
    segmentIndex,
    wordIndex: wordIndexAt(track.segments[segmentIndex], ms),
  };
}

export interface ChapterRun {
  chapter: ChapterId;
  startMs: number;
  /** First segment of the run. */
  segmentIndex: number;
}

/** Consecutive segments of the same chapter, in play order. */
export function chapterRuns(segments: readonly Segment[]): ChapterRun[] {
  const runs: ChapterRun[] = [];
  segments.forEach((segment, segmentIndex) => {
    if (runs[runs.length - 1]?.chapter === segment.chapter) return;
    runs.push({
      chapter: segment.chapter,
      startMs: segment.startMs,
      segmentIndex,
    });
  });
  return runs;
}

export function chapterStart(
  segments: readonly Segment[],
  chapter: ChapterId,
): number | null {
  return (
    segments.find((segment) => segment.chapter === chapter)?.startMs ?? null
  );
}

/** Start of the following chapter, or null on the last one. */
export function nextChapterStart(
  segments: readonly Segment[],
  ms: number,
): number | null {
  const runs = chapterRuns(segments);
  const current = Math.max(0, lastStartedIndex(runs, ms));
  return runs[current + 1]?.startMs ?? null;
}

export function previousChapterStart(
  segments: readonly Segment[],
  ms: number,
): number | null {
  const runs = chapterRuns(segments);
  if (runs.length === 0) return null;
  const current = Math.max(0, lastStartedIndex(runs, ms));
  if (ms - runs[current].startMs > RESTART_CHAPTER_AFTER_MS) {
    return runs[current].startMs;
  }
  return runs[Math.max(0, current - 1)].startMs;
}

const TERMINAL = /[.!?…]["'”’)\]]*$/;
const ABBREVIATION =
  /^(?:st|mr|mrs|ms|dr|prof|mt|ft|no|approx|e\.g|i\.e|vs)\.$/i;

function endsSentence(word: Word, next: Word | undefined): boolean {
  const text = word.text.trim();
  if (!TERMINAL.test(text)) return false;
  if (!next) return true;
  if (ABBREVIATION.test(text)) return false;
  // "a.m. on Tuesday": a lowercase continuation is the same sentence.
  return !/^\p{Ll}/u.test(next.text.trim());
}

export interface Sentence {
  /** Word indices within the segment, inclusive. */
  from: number;
  to: number;
  startMs: number;
  endMs: number;
}

/** Punctuation-delimited sentences of a segment. */
export function sentencesOf(segment: Segment): Sentence[] {
  const { words } = segment;
  if (words.length === 0) {
    return [
      { from: 0, to: -1, startMs: segment.startMs, endMs: segment.endMs },
    ];
  }
  const sentences: Sentence[] = [];
  let from = 0;
  words.forEach((word, index) => {
    if (index < words.length - 1 && !endsSentence(word, words[index + 1])) {
      return;
    }
    const startMs =
      from === 0
        ? segment.startMs
        : Math.max(
            words[from - 1].endMs,
            words[from].startMs - CAPTION_LEAD_MS,
          );
    sentences.push({ from, to: index, startMs, endMs: word.endMs });
    from = index + 1;
  });
  return sentences;
}

/**
 * Where "replay sentence" should seek: the start of the sentence being heard,
 * or of the one before when the current one has only just begun.
 */
export function replaySentenceStart(track: Track, ms: number): number | null {
  const sentences = track.segments.flatMap(sentencesOf);
  if (sentences.length === 0) return null;
  let index = Math.max(0, lastStartedIndex(sentences, ms));
  if (
    index > 0 &&
    ms - sentences[index].startMs < PREVIOUS_SENTENCE_WINDOW_MS
  ) {
    index -= 1;
  }
  return sentences[index].startMs;
}
