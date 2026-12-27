/**
 * Assembles the two scripts of a generated edition: model-written openings and
 * story lines around the reviewed guide narration, which is never rewritten.
 */
import type { Chapter, Weather } from "../../shared/types";
import type { ScriptLineDoc, StoryDoc } from "../schema";
import { weatherLine } from "./weather";

export interface SpokenStory {
  key: string;
  line: string;
  /** "What changes for you", when the story affects a guide recommendation. */
  changeLine?: string;
  routeKey?: string;
}

export interface ComposeInput {
  opening: string;
  closing: string;
  spoken: SpokenStory[];
  stories: StoryDoc[];
  featuredCardKeys: string[];
  cards: { key: string; chapter: Chapter; pinKey?: string; order: number }[];
  clips: { key: string; pinKey?: string }[];
  weather: Weather | null;
  localDate: string;
}

const CARDS_PER_CHAPTER: [Chapter, number][] = [
  ["getting-around", 1],
  ["stay", 2],
  ["eat", 2],
  ["living", 1],
];
const MAX_CLIPS = 2;
export const QUIET_DAY_LINE = "Nothing in today's sources changes your plans.";

export function composeScripts(input: ComposeInput): {
  discover: ScriptLineDoc[];
  today: ScriptLineDoc[];
} {
  const host = (
    chapter: Chapter,
    text: string,
    extra: Partial<ScriptLineDoc> = {},
  ): ScriptLineDoc => ({ chapter, speaker: "host", text, ...extra });

  // A transport tip that today's news changes is told as "usually X, but now Y",
  // so it is spoken with the story rather than again later.
  const told = new Set<string>();
  const usualFor = (pinKey: string) =>
    input.cards.find(
      (c) => c.pinKey === pinKey && c.chapter === "getting-around",
    );

  const news = input.spoken.flatMap((spoken) => {
    const story = input.stories.find((s) => s.key === spoken.key);
    if (!story) return [];
    const change = story.affectsPinKey ? spoken.changeLine : undefined;
    const usual = change ? usualFor(story.affectsPinKey!) : undefined;
    const lines: ScriptLineDoc[] = [];
    // "Usually X, but now Y" already tells the story; saying it first repeats it.
    if (usual && !told.has(usual.key)) {
      told.add(usual.key);
      lines.push(host("today", "", { cardKey: usual.key }));
    } else {
      lines.push(
        host("today", spoken.line, {
          storyKey: story.key,
          ...(story.pinKey ? { pinKey: story.pinKey } : {}),
          ...(spoken.routeKey ? { routeKey: spoken.routeKey } : {}),
        }),
      );
    }
    if (change && story.affectsPinKey) {
      lines.push(
        host("today", change, {
          storyKey: story.key,
          pinKey: story.pinKey ?? story.affectsPinKey,
          ...(spoken.routeKey ? { routeKey: spoken.routeKey } : {}),
        }),
      );
    }
    return lines;
  });

  // The arrival card: a "today" card for a place a local has been recorded saying.
  const arrival = input.cards.find(
    (card) =>
      card.chapter === "today" &&
      input.clips.some((clip) => clip.pinKey === card.pinKey),
  );
  const welcome = arrival ? [host("today", "", { cardKey: arrival.key })] : [];

  const forecast = input.weather?.days.find((d) => d.date === input.localDate);
  const weather = forecast
    ? [host("today", weatherLine(forecast), { weather: true })]
    : [];

  // Guide cards a story touches come first, then the editor's picks.
  const affected = new Set(input.stories.map((s) => s.affectsPinKey));
  const rank = (card: ComposeInput["cards"][number]) => {
    if (card.pinKey && affected.has(card.pinKey)) return -1;
    const featured = input.featuredCardKeys.indexOf(card.key);
    return featured >= 0
      ? featured
      : input.featuredCardKeys.length + card.order;
  };
  const guide = CARDS_PER_CHAPTER.flatMap(([chapter, count]) =>
    input.cards
      .filter((card) => card.chapter === chapter && !told.has(card.key))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, count)
      // The text is replaced by the card's reviewed narration when resolved.
      .map((card) => host(chapter, "", { cardKey: card.key })),
  );

  // Play a local's pronunciation right after the host first shows that place.
  const used = new Set<string>();
  const withClips = (lines: ScriptLineDoc[]) =>
    lines.flatMap((line) => {
      const card = input.cards.find((c) => c.key === line.cardKey);
      const pinKey = line.pinKey ?? card?.pinKey;
      const clip = input.clips.find(
        (c) => c.pinKey && c.pinKey === pinKey && !used.has(c.key),
      );
      if (!clip || used.size >= MAX_CLIPS) return [line];
      used.add(clip.key);
      return [
        line,
        {
          chapter: line.chapter,
          speaker: "local" as const,
          text: "",
          clipKey: clip.key,
        },
      ];
    });

  const quiet = news.length === 0 ? [host("today", QUIET_DAY_LINE)] : [];
  return {
    discover: [
      host("today", input.opening),
      ...withClips([...welcome, ...news, ...guide]),
      ...weather,
      host("today", input.closing),
    ],
    today: [
      host("today", input.opening),
      ...weather,
      ...news,
      ...quiet,
      host("today", input.closing),
    ],
  };
}
