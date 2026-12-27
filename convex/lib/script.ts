/**
 * Turns script lines (which only name keys) into fully referenced lines: the
 * words to speak, what the map shows and which sources stand behind them.
 */
import type { SourceRef } from "../../shared/types";
import type { ScriptLineDoc } from "../schema";
import { WEATHER_SOURCE } from "./weather";

export interface Catalog {
  cards: {
    key: string;
    narration: string;
    pinKey?: string;
    mediaKey?: string;
    source: SourceRef;
  }[];
  pins: { key: string; mediaKey?: string; source: SourceRef }[];
  media: { key: string }[];
  routes: { key: string; source: SourceRef }[];
  clips: {
    key: string;
    place: string;
    pinKey?: string;
    transcript: string;
    datasetTranscript: string;
    sourceUrl: string;
    attribution: string;
  }[];
  stories: { key: string; source: SourceRef }[];
}

export interface ResolvedLine extends Omit<ScriptLineDoc, "cardKey"> {
  sources: SourceRef[];
}

export function resolveScript(
  lines: ScriptLineDoc[],
  catalog: Catalog,
): { lines: ResolvedLine[]; problems: string[] } {
  const problems: string[] = [];

  const find = <T extends { key: string }>(
    kind: string,
    items: T[],
    key: string | undefined,
  ): T | undefined => {
    if (key === undefined) return undefined;
    const found = items.find((item) => item.key === key);
    if (!found) problems.push(`Unknown ${kind} "${key}"`);
    return found;
  };

  const resolved = lines.map((line) => {
    const { cardKey, weather, ...rest } = line;
    const card = find("card", catalog.cards, cardKey);
    const clip = find("clip", catalog.clips, line.clipKey);
    if (line.speaker === "local" && !clip) {
      problems.push(`Local line has no recording: "${line.text}"`);
    }

    const pinKey = line.pinKey ?? card?.pinKey ?? clip?.pinKey;
    const pin = find("pin", catalog.pins, pinKey);
    const route = find("route", catalog.routes, line.routeKey);
    const story = find("story", catalog.stories, line.storyKey);
    const mediaKey = line.mediaKey ?? card?.mediaKey ?? pin?.mediaKey;
    find("media", catalog.media, mediaKey);

    const sources: SourceRef[] = [];
    if (clip) {
      sources.push({
        title: `Recording of ${clip.place}`,
        url: clip.sourceUrl,
        publisher: "OpenSLR",
      });
    }
    if (card) sources.push(card.source);
    if (story) sources.push(story.source);
    if (route) sources.push(route.source);
    if (weather) sources.push(WEATHER_SOURCE);
    if (sources.length === 0 && pin) sources.push(pin.source);

    return {
      ...rest,
      // A local line's captions are what the recording was heard to say.
      text: clip
        ? clip.transcript || clip.datasetTranscript
        : (card?.narration ?? line.text),
      ...(pinKey ? { pinKey } : {}),
      ...(mediaKey ? { mediaKey } : {}),
      sources: sources.filter(
        (source, i) => sources.findIndex((s) => s.url === source.url) === i,
      ),
    };
  });

  return { lines: resolved, problems: [...new Set(problems)] };
}
