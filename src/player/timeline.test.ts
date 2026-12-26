import { describe, expect, it } from "vitest";
import { segment, track } from "./fixtures";
import {
  chapterRuns,
  chapterStart,
  clampPosition,
  lastStartedIndex,
  locate,
  nextChapterStart,
  previousChapterStart,
  replaySentenceStart,
  segmentIndexAt,
  sentencesOf,
  wordIndexAt,
} from "./timeline";

const { segments } = track();

describe("lastStartedIndex", () => {
  it("matches a linear scan at every boundary", () => {
    const items = [0, 5, 5, 9, 20, 21, 50].map((startMs) => ({ startMs }));
    for (let ms = -2; ms <= 60; ms++) {
      const expected = items.filter((item) => item.startMs <= ms).length - 1;
      expect(lastStartedIndex(items, ms)).toBe(expected);
    }
  });

  it("handles an empty list", () => {
    expect(lastStartedIndex([], 100)).toBe(-1);
  });
});

describe("segment and word lookup", () => {
  it("changes segment exactly on its start", () => {
    expect(segmentIndexAt(segments, 5999)).toBe(0);
    expect(segmentIndexAt(segments, 6000)).toBe(1);
  });

  it("holds the previous segment and its last word through a gap", () => {
    expect(locate(track(), 8000)).toEqual({ segmentIndex: 1, wordIndex: 2 });
  });

  it("uses the first segment during a lead-in, with no word yet", () => {
    const late = [segment("x", "today", 800, "Hello there.")];
    expect(segmentIndexAt(late, 0)).toBe(0);
    expect(wordIndexAt(late[0], 0)).toBe(-1);
  });

  it("holds a word until the next one starts", () => {
    expect(wordIndexAt(segments[0], 0)).toBe(0);
    expect(wordIndexAt(segments[0], 499)).toBe(0);
    expect(wordIndexAt(segments[0], 500)).toBe(1);
  });

  it("returns -1 for no segments", () => {
    expect(locate(track({ segments: [] }), 10)).toEqual({
      segmentIndex: -1,
      wordIndex: -1,
    });
  });
});

describe("clampPosition", () => {
  it("keeps seeks inside the track", () => {
    expect(clampPosition(-5, 100)).toBe(0);
    expect(clampPosition(500, 100)).toBe(100);
    expect(clampPosition(Number.NaN, 100)).toBe(0);
  });
});

describe("chapters", () => {
  it("groups consecutive segments", () => {
    expect(chapterRuns(segments).map((run) => run.startMs)).toEqual([
      0, 9000, 15000,
    ]);
  });

  it("finds a chapter's first start", () => {
    expect(chapterStart(segments, "getting-around")).toBe(9000);
    expect(chapterStart(segments, "living")).toBeNull();
  });

  it("goes to the next chapter, not the next segment", () => {
    expect(nextChapterStart(segments, 100)).toBe(9000);
    expect(nextChapterStart(segments, 9000)).toBe(15000);
    expect(nextChapterStart(segments, 16000)).toBeNull();
  });

  it("restarts the chapter once more than three seconds in", () => {
    expect(previousChapterStart(segments, 12001)).toBe(9000);
    expect(previousChapterStart(segments, 12000)).toBe(0);
    expect(previousChapterStart(segments, 9000)).toBe(0);
    expect(previousChapterStart(segments, 100)).toBe(0);
    expect(previousChapterStart([], 100)).toBeNull();
  });
});

describe("sentences", () => {
  it("splits on punctuation", () => {
    expect(sentencesOf(segments[0]).map((s) => [s.from, s.to])).toEqual([
      [0, 4],
      [5, 9],
    ]);
  });

  it("keeps abbreviations and lowercase continuations together", () => {
    const line = segment(
      "x",
      "today",
      0,
      "Walk to St. Andrew Square at 6 p.m. on Tuesday. Then stop.",
    );
    expect(sentencesOf(line)).toHaveLength(2);
  });

  it("treats a closing quote after the stop as the end", () => {
    const line = segment("x", "today", 0, "They said “Aye.” We left.");
    expect(sentencesOf(line)).toHaveLength(2);
  });

  it("replays the sentence being heard", () => {
    expect(replaySentenceStart(track(), 1500)).toBe(0);
    expect(replaySentenceStart(track(), 4000)).toBe(2440);
  });

  it("replays the one before when a sentence has just begun", () => {
    expect(replaySentenceStart(track(), 2600)).toBe(0);
    expect(replaySentenceStart(track(), 6500)).toBe(2440);
  });

  it("replays the last sentence from a later gap", () => {
    expect(replaySentenceStart(track(), 8500)).toBe(6000);
    expect(replaySentenceStart(track(), 20000)).toBe(15000);
  });

  it("copes with the start and with no sentences", () => {
    expect(replaySentenceStart(track(), 0)).toBe(0);
    expect(replaySentenceStart(track({ segments: [] }), 0)).toBeNull();
  });
});
