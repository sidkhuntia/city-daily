/** What the screen should show for a moment of the briefing, or for a tapped pin. */
import {
  CHAPTERS,
  type Card,
  type Chapter,
  type ChapterId,
  type CityBundle,
  type MediaAsset,
  type Pin,
  type PronunciationClip,
  type Segment,
  type SourceRef,
  type Track,
} from "../../shared/types";

export interface Moment {
  title: string;
  why: string;
  source: SourceRef | null;
  media: MediaAsset | null;
  pin: Pin | null;
  chapter: Chapter;
}

export function chapterLabel(chapter: ChapterId): string {
  return CHAPTERS.find((c) => c.id === chapter)?.label ?? chapter;
}

export function chapterHeading(chapter: Chapter): string {
  switch (chapter) {
    case "today":
      return "More from today";
    case "getting-around":
      return "More on getting around";
    case "stay":
      return "Places to stay";
    case "eat":
      return "Where to eat";
    case "living":
      return "More on living here";
  }
}

function mediaFor(bundle: CityBundle, ...keys: (string | undefined)[]) {
  for (const key of keys)
    if (key && bundle.media[key]) return bundle.media[key];
  return null;
}

export function momentForPin(
  bundle: CityBundle,
  pinKey: string,
): Moment | null {
  const pin = bundle.pins.find((p) => p.key === pinKey);
  if (!pin) return null;
  const card = bundle.cards.find((c) => c.pinKey === pinKey);
  return {
    title: pin.name,
    why: card?.summary ?? pin.description,
    source: card?.source ?? pin.source,
    media: mediaFor(
      bundle,
      pin.mediaKey,
      card?.mediaKey,
      bundle.city.heroMediaKey,
    ),
    pin,
    chapter: card?.chapter ?? "today",
  };
}

export function momentForSegment(
  bundle: CityBundle,
  track: Track,
  index: number,
): Moment {
  const segment: Segment | undefined = track.segments[Math.max(0, index)];
  const pin = bundle.pins.find((p) => p.key === segment?.pinKey) ?? null;
  const story = bundle.stories.find((s) => s.key === segment?.storyKey);
  const card: Card | undefined =
    bundle.cards.find(
      (c) => pin && c.pinKey === pin.key && c.chapter === segment?.chapter,
    ) ?? bundle.cards.find((c) => pin && c.pinKey === pin.key);
  // Keep the last photograph on screen rather than flashing back to the hero.
  let media = mediaFor(
    bundle,
    segment?.mediaKey,
    pin?.mediaKey,
    card?.mediaKey,
  );
  for (let i = index - 1; !media && i >= 0; i--) {
    media = mediaFor(bundle, track.segments[i].mediaKey);
  }
  // Briefings have no walk stops; those play on their own screen.
  const chapter = (segment?.chapter ?? "today") as Chapter;
  // A generated edition speaks the impact word for word; don't print it twice.
  const impact =
    story?.impact === segment?.text ? story?.headline : story?.impact;
  return {
    title:
      pin?.name ??
      story?.headline ??
      card?.title ??
      `Welcome to ${bundle.city.name}`,
    why:
      impact ??
      card?.summary ??
      story?.summary ??
      pin?.description ??
      bundle.edition.teaser,
    source:
      segment?.sources[0] ??
      story?.source ??
      card?.source ??
      pin?.source ??
      null,
    media: media ?? mediaFor(bundle, bundle.city.heroMediaKey),
    pin,
    chapter,
  };
}

export interface ChapterSpan {
  chapter: ChapterId;
  startMs: number;
  endMs: number;
}

/** Contiguous chapter runs covering the whole track. */
export function chapterSpans(track: Track): ChapterSpan[] {
  const spans: ChapterSpan[] = [];
  for (const segment of track.segments) {
    const last = spans[spans.length - 1];
    if (last?.chapter === segment.chapter) last.endMs = segment.endMs;
    else {
      if (last) last.endMs = segment.startMs;
      spans.push({
        chapter: segment.chapter,
        startMs: spans.length ? segment.startMs : 0,
        endMs: segment.endMs,
      });
    }
  }
  const last = spans[spans.length - 1];
  if (last) last.endMs = Math.max(last.endMs, track.durationMs);
  return spans;
}

/** Recordings that say the name of this place, one per accent. */
export function clipsFor(
  bundle: CityBundle,
  pin: Pin | null,
  clipKey?: string,
): PronunciationClip[] {
  const spoken = bundle.clips.find((c) => c.key === clipKey);
  const matches = bundle.clips.filter(
    (c) =>
      (pin &&
        (c.pinKey === pin.key ||
          pin.name.toLowerCase().includes(c.place.toLowerCase()))) ||
      (spoken && c.place === spoken.place),
  );
  return matches.filter(
    (clip, i) => matches.findIndex((c) => c.accent === clip.accent) === i,
  );
}

export function allSources(bundle: CityBundle, track: Track): SourceRef[] {
  const byUrl = new Map<string, SourceRef>();
  const add = (source: SourceRef) => {
    if (!byUrl.has(source.url)) byUrl.set(source.url, source);
  };
  track.segments.forEach((s) => s.sources.forEach(add));
  bundle.stories.forEach((s) => add(s.source));
  bundle.cards.forEach((c) => add(c.source));
  bundle.pins.forEach((p) => add(p.source));
  bundle.routes.forEach((r) => add(r.source));
  return [...byUrl.values()];
}

export function sortedCards(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.order - b.order);
}
