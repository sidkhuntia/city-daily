import { describe, expect, test } from "vitest";
import { wav } from "../test.fixtures";
import {
  CEILING_DB,
  TARGET_DB,
  normalizeLoudness,
  speechRms,
} from "./loudness";
import { MP3_KBPS, encodeMp3 } from "./mp3";
import { findNameSpan } from "./nameSpan";
import {
  SAMPLE_RATE,
  bytesFromPcm,
  msToSamples,
  parseWav,
  pcmFromBytes,
} from "./pcm";
import { MP3_DELAY_MS, PAUSE_MS, buildTimeline } from "./timeline";

/** Silence, a tone from `from` to `to`, silence. */
function tone(totalMs: number, from: number, to: number, amplitude: number) {
  const pcm = new Int16Array(msToSamples(totalMs));
  for (let i = msToSamples(from); i < msToSamples(to); i++) {
    pcm[i] = Math.round(
      amplitude * Math.sin((2 * Math.PI * 200 * i) / SAMPLE_RATE),
    );
  }
  return pcm;
}

const db = (x: number) => 20 * Math.log10(x);
const peak = (pcm: Int16Array) =>
  pcm.reduce((max, x) => Math.max(max, Math.abs(x)), 0);

describe("loudness", () => {
  test("brings quiet and loud speech to the same level", () => {
    for (const amplitude of [300, 4000, 30000]) {
      const out = normalizeLoudness(tone(2000, 0, 2000, amplitude));
      expect(db(speechRms(out))).toBeCloseTo(TARGET_DB, 0);
    }
  });

  test("ignores silence when measuring", () => {
    const mostlySilent = tone(4000, 0, 500, 4000);
    expect(db(speechRms(mostlySilent))).toBeCloseTo(
      db(speechRms(tone(500, 0, 500, 4000))),
      1,
    );
    expect(speechRms(new Int16Array(4800))).toBe(0);
  });

  test("limits peaks below the ceiling", () => {
    const spiky = tone(2000, 0, 2000, 800);
    spiky[10_000] = 32_000;
    expect(peak(normalizeLoudness(spiky))).toBeLessThanOrEqual(
      Math.ceil(32768 * 10 ** (CEILING_DB / 20)),
    );
  });
});

describe("timeline", () => {
  const line = (
    chapter: "today" | "stay",
    speaker: "host" | "local" = "host",
  ) => ({
    chapter,
    speaker,
    pcm: tone(2000, 500, 1500, 4000),
    words: [
      { text: "Hello", startMs: 500, endMs: 900 },
      { text: "there", startMs: 1000, endMs: 1500 },
    ],
  });

  test("places segments and words after trimming and pauses", () => {
    const { placed, durationMs, pcm } = buildTimeline([
      line("today"),
      line("today"),
      line("stay"),
      line("stay", "local"),
    ]);
    // 500 ms of speech padding is cut to 80 before and 180 after.
    const length = 80 + 1000 + 180;
    const first = PAUSE_MS.lead + MP3_DELAY_MS;
    expect(placed[0]).toEqual({
      startMs: first,
      endMs: first + length,
      words: [
        { text: "Hello", startMs: first + 80, endMs: first + 480 },
        { text: "there", startMs: first + 580, endMs: first + 1080 },
      ],
    });
    const gaps = placed.slice(1).map((p, i) => p.startMs - placed[i].endMs);
    expect(gaps).toEqual([
      PAUSE_MS.line,
      PAUSE_MS.chapter,
      PAUSE_MS.aroundLocal,
    ]);
    expect(durationMs).toBe(placed[3].endMs + PAUSE_MS.tail);
    expect(pcm.length).toBe(msToSamples(durationMs - MP3_DELAY_MS));
  });

  test("clamps odd timings so words stay ordered inside the segment", () => {
    const { placed } = buildTimeline([
      {
        ...line("today"),
        words: [
          { text: "a", startMs: 500, endMs: 1500 },
          { text: "-", startMs: 400, endMs: 400 },
          { text: "b", startMs: 1400, endMs: 9000 },
        ],
      },
    ]);
    const [{ words, startMs, endMs }] = placed;
    let previous = startMs;
    for (const word of words) {
      expect(word.startMs).toBeGreaterThanOrEqual(previous);
      expect(word.endMs).toBeGreaterThanOrEqual(word.startMs);
      expect(word.endMs).toBeLessThanOrEqual(endMs);
      previous = word.startMs;
    }
  });
});

describe("files", () => {
  test("reads the WAV format the recordings use", () => {
    const pcm = tone(100, 0, 100, 1000);
    expect(parseWav(wav(pcm))).toEqual(pcm);
    expect(pcmFromBytes(bytesFromPcm(pcm))).toEqual(pcm);
    const wrongRate = wav(pcm);
    new DataView(wrongRate.buffer).setUint32(24, 44100, true);
    expect(() => parseWav(wrongRate)).toThrow("24000 Hz mono");
    expect(() => parseWav(new Uint8Array(20))).toThrow("Not a WAV");
  });

  test("encodes constant bitrate MP3", () => {
    const mp3 = encodeMp3(tone(5000, 0, 5000, 8000));
    expect(mp3[0]).toBe(0xff);
    expect(mp3.length).toBeGreaterThan((MP3_KBPS * 1000 * 5) / 8 - 500);
    expect(mp3.length).toBeLessThan((MP3_KBPS * 1000 * 5) / 8 + 1000);
  });
});

describe("name span", () => {
  const words = "I live near Saint Andrew Square these days"
    .split(" ")
    .map((text, i) => ({ text, startMs: i * 400, endMs: i * 400 + 300 }));

  test("finds the place, allowing spelling differences", () => {
    expect(findNameSpan(words, "St Andrew Square", 4000)).toEqual({
      nameStartMs: 3 * 400 - 60,
      nameEndMs: 5 * 400 + 300 + 140,
    });
    expect(findNameSpan(words.slice(4), "Andru Square", 4000).nameStartMs).toBe(
      4 * 400 - 60,
    );
  });

  test("falls back to the whole clip when the name is not heard", () => {
    expect(findNameSpan(words, "Leith Walk", 4000)).toEqual({
      nameStartMs: 0,
      nameEndMs: 4000,
    });
  });
});
