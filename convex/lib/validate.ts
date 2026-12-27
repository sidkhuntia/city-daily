/**
 * The publication gate. Pure, so every rule is testable; `editions.publish`
 * runs it inside the publishing transaction.
 */
import type { StoryDoc, TrackDoc } from "../schema";
import { ungroundedFacts } from "./grounding";
import { addDays, isIsoDate } from "./time";
import { normalizeUrl } from "./urls";
import { WEATHER_SOURCE } from "./weather";

export const DURATION_BOUNDS_MS = {
  discover: { min: 30_000, max: 180_000 },
  today: { min: 8_000, max: 120_000 },
};
export const MAX_STORIES = 3;

export interface EditionCandidate {
  origin: "curated" | "generated";
  localDate: string;
  /** The date in the city now: nothing that ended before it may be published. */
  today: string;
  tracks: Omit<TrackDoc, "audioStorageId">[];
  stories: StoryDoc[];
  keys: {
    pins: Set<string>;
    media: Set<string>;
    routes: Set<string>;
    clips: Set<string>;
  };
  /** Reviewed guide lines: reused as they are, so not re-checked. */
  cardNarrations: Set<string>;
}

function storyDates(story: StoryDoc): string[] {
  const dates = [story.source.publishedAt?.slice(0, 10)];
  const { eventStart, eventEnd } = story;
  if (eventStart && isIsoDate(eventStart)) {
    const last = eventEnd && isIsoDate(eventEnd) ? eventEnd : eventStart;
    // Every day of a short event may be named; long runs only by their ends.
    for (let i = 0, d = eventStart; i < 14 && d <= last; i++) {
      dates.push(d);
      d = addDays(d, 1);
    }
  }
  dates.push(eventEnd);
  return dates.filter((d): d is string => !!d && isIsoDate(d));
}

const storyTexts = (s: StoryDoc) => [
  s.headline,
  s.summary,
  s.sourceExcerpt,
  s.source.title,
  s.source.publisher,
];

export function validateEdition(edition: EditionCandidate): string[] {
  const problems: string[] = [];
  const { localDate, today, stories, keys } = edition;
  const cutoff = today > localDate ? today : localDate;

  if (stories.length > MAX_STORIES) {
    problems.push(`More than ${MAX_STORIES} stories`);
  }
  const urls = new Set<string>();
  for (const story of stories) {
    const where = `Story "${story.key}"`;
    const url = normalizeUrl(story.source.url);
    // Editors may write two hand-checked stories from one advisory; a model
    // doing so has reported the same thing twice.
    if (edition.origin === "generated" && urls.has(url)) {
      problems.push(`${where} repeats a source URL`);
    }
    urls.add(url);
    if (!/^https?:\/\//.test(story.source.url)) {
      problems.push(`${where} has no source URL`);
    }
    if (!story.sourceExcerpt.trim()) {
      problems.push(`${where} has no supporting excerpt`);
    }
    for (const date of [story.eventStart, story.eventEnd]) {
      if (date !== undefined && !isIsoDate(date)) {
        problems.push(`${where} has an invalid date "${date}"`);
      }
    }
    const ends = story.eventEnd ?? story.eventStart;
    if (ends && ends < cutoff) {
      problems.push(`${where} ended on ${ends}, before ${cutoff}`);
    }
    for (const pin of [story.pinKey, story.affectsPinKey]) {
      if (pin && !keys.pins.has(pin)) {
        problems.push(`${where} refers to unknown pin "${pin}"`);
      }
    }
  }

  const modes = edition.tracks.map((t) => t.mode).sort();
  if (modes.join() !== "discover,today") {
    problems.push("An edition needs exactly one discover and one today track");
  }

  const storyKeys = new Set(stories.map((s) => s.key));
  for (const track of edition.tracks) {
    const bounds = DURATION_BOUNDS_MS[track.mode];
    if (track.durationMs < bounds.min || track.durationMs > bounds.max) {
      problems.push(
        `${track.mode} track is ${track.durationMs} ms, outside ${bounds.min}-${bounds.max} ms`,
      );
    }
    if (track.segments.length === 0) {
      problems.push(`${track.mode} track has no segments`);
    }

    let previousEnd = 0;
    for (const segment of track.segments) {
      const where = `${track.mode} segment ${segment.id}`;
      if (
        segment.startMs < previousEnd ||
        segment.endMs <= segment.startMs ||
        segment.endMs > track.durationMs
      ) {
        problems.push(`${where} is out of order or outside the track`);
      }
      previousEnd = segment.endMs;

      if (segment.words.length === 0) problems.push(`${where} has no words`);
      let previousStart = segment.startMs;
      for (const word of segment.words) {
        if (
          word.startMs < previousStart ||
          word.endMs < word.startMs ||
          word.endMs > segment.endMs
        ) {
          problems.push(`${where} has bad timing for "${word.text}"`);
          break;
        }
        previousStart = word.startMs;
      }

      const refs: [string, string | undefined, Set<string>][] = [
        ["pin", segment.pinKey, keys.pins],
        ["media", segment.mediaKey, keys.media],
        ["route", segment.routeKey, keys.routes],
        ["clip", segment.clipKey, keys.clips],
        ["story", segment.storyKey, storyKeys],
      ];
      for (const [kind, key, known] of refs) {
        if (key && !known.has(key)) {
          problems.push(`${where} refers to unknown ${kind} "${key}"`);
        }
      }

      const isCard = edition.cardNarrations.has(segment.text);
      const factual =
        isCard ||
        !!(
          segment.pinKey ||
          segment.routeKey ||
          segment.storyKey ||
          segment.clipKey
        );
      if (factual && !segment.sources.some((s) => /^https?:\/\//.test(s.url))) {
        problems.push(`${where} states a fact without a source`);
      }

      const isWeather = segment.sources.some(
        (s) => s.url === WEATHER_SOURCE.url,
      );
      if (
        edition.origin !== "generated" ||
        segment.speaker !== "host" ||
        isCard ||
        isWeather
      ) {
        continue;
      }
      const cited = segment.storyKey
        ? stories.filter((s) => s.key === segment.storyKey)
        : stories;
      const missing = ungroundedFacts(segment.text, {
        texts: cited.flatMap(storyTexts),
        dates: [localDate, ...cited.flatMap(storyDates)],
      });
      if (missing.length > 0) {
        problems.push(
          `${where} says ${missing.join(", ")}, which its sources do not: "${segment.text}"`,
        );
      }
    }
  }

  return problems;
}
