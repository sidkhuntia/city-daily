/** Test data: a small track with known word timings. Imported by tests only. */
import type { Chapter, Segment, Track } from "../../shared/types";

/** Words are 400ms long with 100ms between them. */
export function segment(
  id: string,
  chapter: Chapter,
  startMs: number,
  text: string,
): Segment {
  const words = text.split(" ").map((word, index) => ({
    text: word,
    startMs: startMs + index * 500,
    endMs: startMs + index * 500 + 400,
  }));
  return {
    id,
    chapter,
    speaker: "host",
    text,
    startMs,
    endMs: words[words.length - 1].endMs,
    words,
    sources: [],
  };
}

/**
 * a: today 0-4900, two sentences (starting at 0 and 2440).
 * b: today 6000-7400. c: getting-around 9000-12900. d: eat 15000-16400.
 */
export function track(overrides: Partial<Track> = {}): Track {
  return {
    mode: "discover",
    audioUrl: "/audio/edinburgh.mp3",
    durationMs: 20000,
    segments: [
      segment(
        "a",
        "today",
        0,
        "Welcome to Edinburgh, one two. You picked quite a week.",
      ),
      segment("b", "today", 6000, "Meet at Waverley."),
      segment(
        "c",
        "getting-around",
        9000,
        "Trams stop at West End from Wednesday evening.",
      ),
      segment("d", "eat", 15000, "Try the tablet."),
    ],
    ...overrides,
  };
}
