"use node";
/**
 * Writes a walk with Mastra agents: one tells the stories, a second checks
 * every sentence against its source, and code adds the figures.
 */
import { v } from "convex/values";
import type { SourceRef } from "../../shared/types";
import type { Economy, Nearby, Spot } from "../../shared/walk";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { env, internalAction } from "../_generated/server";
import { answerModels } from "../editorial/model";
import { consult } from "../lib/consult";
import { ungroundedFacts } from "../lib/grounding";
import { localDate } from "../lib/time";
import { publisherFromUrl } from "../lib/urls";
import { lngLat, sourceRef, stopEvidence, walkKind, walkLine } from "../schema";
import { cleanMarkdown } from "../sources/documents";
import { createReader } from "../sources/firecrawl";
import { everyday } from "./everyday";
import {
  MOVE_WRITER,
  RENT_DESK,
  VISIT_WRITER,
  WALK_CHECKER,
  checkerPrompt,
  closingLines,
  draft,
  fallback,
  leadIn,
  plain,
  rentReply,
  screen,
  standing,
  verdicts,
  vouched,
  writerPrompt,
  type WalkBrief,
} from "./script";

const quoted = v.object({ text: v.string(), source: sourceRef });

interface Line {
  /** -1 opens the walk; the number after the last stop closes it. */
  stop: number;
  text: string;
  sources: SourceRef[];
}

export const writeWalk = internalAction({
  args: {
    key: v.string(),
    kind: walkKind,
    stops: v.array(stopEvidence),
    route: v.array(lngLat),
    distance: v.number(),
    about: v.union(quoted, v.null()),
    residents: v.array(quoted),
  },
  returns: v.array(walkLine),
  handler: async (ctx, args): Promise<Line[]> => {
    const { key, kind, stops } = args;
    const area: Doc<"areas"> | null = await ctx.runQuery(
      internal.walks.areaFor,
      { key },
    );
    if (!area) throw new Error(`Area ${key} is missing`);
    // A mover's shops and stops are plain facts: only the rest need a writer.
    const { nearby, arrival } = area;
    const composed = stops.map(({ spot }) =>
      kind === "move" && nearby
        ? everyday(
            spot as Spot,
            nearby as Nearby,
            arrival ?? null,
            area.city || area.name,
          )
        : null,
    );
    const told = stops.flatMap((_, i) => (composed[i] === null ? [i] : []));
    const brief: WalkBrief = {
      kind,
      area: area.name,
      city: area.city,
      country: area.country,
      about: args.about,
      stops: told
        .map((i) => stops[i])
        .map((s) => ({
          name: s.spot.name,
          what: s.spot.what,
          minutesFromLast: s.minutesFromLast,
          text: s.text,
          sources: s.sources,
        })),
      residents: args.residents,
    };

    const models = answerModels(env);
    const written = await consult({
      id: "walk-writer",
      instructions: kind === "visit" ? VISIT_WRITER : MOVE_WRITER,
      schema: draft,
      models,
      prompt: writerPrompt(brief),
      maxOutputTokens: 2600,
      temperature: 0.5,
    });
    const screened = screen(written, brief);
    // The checker starts on another model: a second opinion, and its own quota.
    const verdict = await consult({
      id: "walk-checker",
      instructions: WALK_CHECKER,
      schema: verdicts,
      models: [...models.slice(1), models[0]],
      prompt: checkerPrompt(screened, brief),
      maxOutputTokens: 2600,
      temperature: 0,
    });
    // A sentence nobody vouched for is not read out.
    const passed = vouched(verdict, screened, brief);
    const kept = standing(screened, passed);
    const total = written.stops.reduce((n, s) => n + s.sentences.length, 0);
    console.log(
      `${area.name} ${kind}: ${total} sentences written, ${screened.length} passed the figures check, ${kept.length} passed the checker`,
    );
    for (const { id, text } of screened) {
      if (!passed.has(id)) console.log(`Not read out: ${text}`);
    }

    const said = (stop: number) =>
      kept
        .filter((s) => s.stop === stop)
        .map((s) => s.text)
        .join(" ");
    const where = [area.name, area.city].filter(Boolean).join(", ");
    const opening =
      said(0) || (kind === "visit" ? "" : "Here is an ordinary week on foot.");
    const lines: Line[] = [
      {
        stop: -1,
        text: `${kind === "visit" ? `This is ${where}.` : `Could you live in ${where}?`} ${opening}`.trim(),
        sources: args.about ? [args.about.source] : [],
      },
    ];
    const spoken = stops.map((stop, i) => {
      const story =
        composed[i]?.text ??
        (said(told.indexOf(i) + 1) ||
          fallback(
            stop.spot.article ? stop.text : (stop.spot.note ?? stop.text),
          ));
      const text =
        `${leadIn(i, stops.length, { name: stop.spot.name, minutesFromLast: stop.minutesFromLast })} ${story}`.trim();
      const sources = [...stop.sources, ...(composed[i]?.sources ?? [])];
      lines.push({ stop: i, text, sources });
      return { ...stop, sources, story };
    });

    const economies: Economy[] = await ctx.runQuery(
      internal.walks.economyList,
      {},
    );
    const closing = closingLines({
      kind,
      city: area.city || area.name,
      country: area.country,
      distance: args.distance,
      fromAirport: area.arrival?.fromAirport ?? null,
      // Said at the station already, when the walk has one.
      toCentre: stops.some((s) => s.spot.kind === "station")
        ? null
        : (area.arrival?.toCentre ?? null),
      rent: area.rent && area.rent !== "none" ? area.rent : null,
      economy: economies.find((e) => e.code === area.countryCode) ?? null,
    });
    const residents = said(told.length + 1);
    if (residents) {
      lines.push({
        stop: stops.length,
        text: residents,
        sources: args.residents.map((r) => r.source),
      });
    }
    lines.push({
      stop: stops.length,
      text: closing.map((l) => l.text).join(" "),
      sources: closing.flatMap((l) => l.sources),
    });

    await ctx.runMutation(internal.walks.saveText, {
      key,
      kind,
      opening: lines[0].text,
      closing: lines
        .filter((l) => l.stop === stops.length)
        .map((l) => l.text)
        .join(" "),
      stops: spoken.map(({ spot, minutesFromLast, story, sources, media }) => ({
        key: spot.key,
        name: spot.name,
        what: spot.what,
        kind: spot.kind,
        coordinates: spot.coordinates,
        minutesFromLast,
        text: story,
        sources,
        ...(media ? { media } : {}),
      })),
      route: args.route,
      distance: args.distance,
    });
    return lines;
  },
});

/** What a one-bedroom flat costs, from a live web search; "none" if unclear. */
export const findRent = internalAction({
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }): Promise<null> => {
    const area: Doc<"areas"> | null = await ctx.runQuery(
      internal.walks.areaFor,
      { key },
    );
    if (!area || (area.rent && area.rent !== "none")) return null;
    const year = localDate(area.timezone, Date.now()).slice(0, 4);
    const save = async (rent: NonNullable<Doc<"areas">["rent"]>) => {
      await ctx.runMutation(internal.walks.savePart, { key, rent });
      return null;
    };
    try {
      const found = await createReader(ctx).searchWeb(
        `average monthly rent one bedroom flat ${area.name} ${area.city || area.country} ${year}`,
      );
      if (!found?.hits.length) return await save("none");
      const texts = found.hits.map((hit) =>
        `${hit.title}. ${cleanMarkdown(hit.snippet)}`.slice(0, 900),
      );
      const answer = await consult({
        id: "rent-desk",
        instructions: RENT_DESK,
        schema: rentReply,
        models: answerModels(env).slice(1),
        prompt: [
          `Neighbourhood: ${area.name}, ${area.city}, ${area.country}. Year: ${year}.`,
          ...texts.map((text, i) => `[${i + 1}] ${text}`),
        ].join("\n\n"),
        maxOutputTokens: 700,
      });
      const used = [...new Set(answer.sourceIds)].filter((id) => texts[id - 1]);
      const invented = ungroundedFacts(answer.sentence, {
        texts: used.map((id) => texts[id - 1]),
        dates: [`${year}-01-01`],
      });
      if (
        !answer.found ||
        used.length === 0 ||
        invented.length > 0 ||
        !/\d/.test(answer.sentence)
      ) {
        console.log(
          `No usable rent for ${area.name}: ${JSON.stringify(answer)}, not in the sources: ${invented.join(", ")}`,
        );
        return await save("none");
      }
      return await save({
        summary: plain(answer.sentence),
        sources: used.map((id) => ({
          title: found.hits[id - 1].title,
          url: found.hits[id - 1].url,
          publisher: publisherFromUrl(found.hits[id - 1].url),
          retrievedAt: new Date(found.retrievedAt).toISOString(),
        })),
      });
    } catch (error) {
      console.warn(`Rent search failed: ${String(error)}`);
      return await save("none");
    }
  },
});

/** Pages that sell the area rather than describe it. */
const SELLERS =
  /(airbnb|booking|expedia|hotels?|agoda|vrbo|zillow|realtor|rightmove|zoopla|idealista|getyourguide|viator)/i;
const SOCIAL = /(facebook|instagram|tiktok|pinterest|youtube)\.com$/;

/** What people who have lived there write about it, from a live web search. */
export const findResidents = internalAction({
  args: { key: v.string() },
  returns: v.array(quoted),
  handler: async (
    ctx,
    { key },
  ): Promise<{ text: string; source: SourceRef }[]> => {
    const area: Doc<"areas"> | null = await ctx.runQuery(
      internal.walks.areaFor,
      { key },
    );
    if (!area) return [];
    try {
      const found = await createReader(ctx).searchWeb(
        `I lived in ${area.name} ${area.city} what is it like to live there pros cons reddit`,
      );
      return (found?.hits ?? [])
        .filter((hit) => {
          const publisher = publisherFromUrl(hit.url);
          return !SELLERS.test(publisher) && !SOCIAL.test(publisher);
        })
        .map((hit) => ({
          text: `${hit.title}: ${cleanMarkdown(hit.snippet)}`.slice(0, 700),
          source: {
            title: hit.title,
            url: hit.url,
            publisher: publisherFromUrl(hit.url),
            retrievedAt: new Date(found!.retrievedAt).toISOString(),
          },
        }))
        .slice(0, 5);
    } catch (error) {
      console.warn(`Residents search failed: ${String(error)}`);
      return [];
    }
  },
});
