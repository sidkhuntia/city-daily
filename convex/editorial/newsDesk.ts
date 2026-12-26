/**
 * Checks the news editor's picks against the documents they claim to come from.
 * URLs and publishers are taken from our documents, never from the model.
 */
import type { StoryDoc } from "../schema";
import { ungroundedFacts, extractFacts } from "../lib/grounding";
import { DAY_MS, addDays, dateParts, isIsoDate } from "../lib/time";
import { normalizeText, overlap, slug } from "../lib/text";
import { normalizeUrl } from "../lib/urls";
import { MAX_STORIES } from "../lib/validate";
import type { NewsSelection, SourceDocument } from "./schemas";

/** Without an event date, a story must have been published this recently. */
const MAX_AGE_DAYS = 7;
const EXCERPT_LENGTH = { min: 20, max: 320 };

/** Whether a date the model extracted is actually written in the source. */
function dateIsCited(date: string, text: string, doc: SourceDocument): boolean {
  const facts = extractFacts(text);
  const { day, weekday } = dateParts(date);
  if (facts.has(`n:${day}`) || facts.has(`weekday:${weekday.toLowerCase()}`)) {
    return true;
  }
  const published = doc.publishedAt?.slice(0, 10);
  if (!published || !isIsoDate(published)) return false;
  return (
    (date === published && /\b(today|tonight)\b/i.test(text)) ||
    (date === addDays(published, 1) && /\btomorrow\b/i.test(text))
  );
}

export function verifySelection(
  selection: NewsSelection,
  documents: SourceDocument[],
  context: { today: string; pinKeys: string[] },
): { stories: StoryDoc[]; rejected: { headline: string; reason: string }[] } {
  const stories: StoryDoc[] = [];
  const rejected: { headline: string; reason: string }[] = [];

  for (const pick of selection.stories) {
    const reject = (reason: string) =>
      rejected.push({ headline: pick.headline, reason });
    const doc = documents[pick.documentIndex];
    if (!doc) {
      reject("cites a document that does not exist");
      continue;
    }
    if (stories.length >= MAX_STORIES) {
      reject("over the story limit");
      continue;
    }
    if (pick.scope !== "local") {
      reject("national news");
      continue;
    }

    const text = `${doc.title}\n${doc.text}`;
    const excerpt = pick.excerpt.trim();
    if (
      excerpt.length < EXCERPT_LENGTH.min ||
      excerpt.length > EXCERPT_LENGTH.max ||
      !normalizeText(text).includes(normalizeText(excerpt))
    ) {
      reject("excerpt is not a short passage of the source");
      continue;
    }
    if (normalizeText(text).includes(normalizeText(pick.summary))) {
      reject("summary copies the publisher's wording");
      continue;
    }

    const valid = (date: string | null) =>
      date && isIsoDate(date) && dateIsCited(date, text, doc) ? date : null;
    const eventStart = valid(pick.eventStart);
    const eventEnd = valid(pick.eventEnd);
    if ((pick.eventStart && !eventStart) || (pick.eventEnd && !eventEnd)) {
      reject("event date is not in the source");
      continue;
    }
    const ends = eventEnd ?? eventStart;
    if (ends && ends < context.today) {
      reject(`event is over (${ends})`);
      continue;
    }
    if (!ends) {
      const published = Date.parse(doc.publishedAt ?? "");
      const age = Date.parse(`${context.today}T00:00:00Z`) - published;
      if (!(age <= MAX_AGE_DAYS * DAY_MS)) {
        reject("no event date and not recently published");
        continue;
      }
    }

    const missing = ungroundedFacts(`${pick.headline}. ${pick.summary}`, {
      texts: [text],
      dates: [eventStart, eventEnd].filter((d): d is string => !!d),
    });
    if (missing.length > 0) {
      reject(`states ${missing.join(", ")}, not found in the source`);
      continue;
    }

    const url = normalizeUrl(doc.url);
    if (
      stories.some(
        (s) =>
          normalizeUrl(s.source.url) === url ||
          overlap(s.headline, pick.headline) > 0.7,
      )
    ) {
      reject("duplicate");
      continue;
    }

    stories.push({
      key: slug(pick.headline) || `story-${stories.length + 1}`,
      headline: pick.headline.trim(),
      summary: pick.summary.trim(),
      source: {
        title: doc.title,
        url: doc.url,
        publisher: doc.publisher,
        retrievedAt: doc.retrievedAt,
        ...(doc.publishedAt ? { publishedAt: doc.publishedAt } : {}),
      },
      sourceExcerpt: excerpt,
      ...(eventStart ? { eventStart } : {}),
      ...(eventEnd ? { eventEnd } : {}),
      ...(pick.pinKey && context.pinKeys.includes(pick.pinKey)
        ? { pinKey: pick.pinKey }
        : {}),
    });
  }

  return { stories, rejected };
}
