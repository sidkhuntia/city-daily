"use node";
/** The Node actions in which the Mastra editors run. */
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { env, internalAction, type ActionCtx } from "../_generated/server";
import { composeScripts } from "../lib/compose";
import { rateLimiter } from "../limits";
import { editionScript, guideDraft, type EditionScript } from "../schema";
import { createReader } from "../sources/firecrawl";
import { documentFields } from "../sources/gather";
import { createEditors } from "./agents";
import { writeEditionCopy } from "./editionWorkflow";
import { relevantSections, verifyGuide } from "./guideDesk";
import { chooseModel, pauseBetweenEditorsMs } from "./model";
import { guidePrompt } from "./prompts";

const GUIDE_PAGES = 3;
const GUIDE_CHARS = 14_000;

/** Fails clearly when no key is set, and counts the calls against the cap. */
async function editorsFor(ctx: ActionCtx, calls: number) {
  const model = chooseModel(env);
  await rateLimiter.limit(ctx, "llmCalls", { count: calls, throws: true });
  return { model, editors: createEditors(model) };
}

export const writeEdition = internalAction({
  args: {
    citySlug: v.string(),
    localDate: v.string(),
    documents: v.array(documentFields),
  },
  returns: editionScript,
  handler: async (
    ctx,
    { citySlug, localDate, documents },
  ): Promise<EditionScript> => {
    const catalog = await ctx.runQuery(internal.catalog.load, {
      citySlug,
      localDate,
    });
    const weather = await ctx.runQuery(internal.weather.current, { citySlug });
    const { model, editors } = await editorsFor(ctx, 2);

    const copy = await writeEditionCopy(
      editors,
      {
        cityName: catalog.city.name,
        localDate,
        documents,
        pins: catalog.pins.map(({ key, name, kind }) => ({ key, name, kind })),
        cards: catalog.cards.map(({ key, chapter, title, pinKey }) => ({
          key,
          chapter,
          title,
          ...(pinKey ? { pinKey } : {}),
        })),
        routes: catalog.routes.map(({ key, name, kind }) => ({
          key,
          name,
          kind,
        })),
      },
      pauseBetweenEditorsMs(model),
    );

    await ctx.runMutation(internal.editions.saveStories, {
      citySlug,
      localDate,
      stories: copy.stories,
    });

    return {
      teaser: copy.teaser,
      ...composeScripts({
        opening: copy.opening,
        closing: copy.closing,
        spoken: copy.spoken,
        stories: copy.stories,
        featuredCardKeys: copy.featuredCardKeys,
        cards: catalog.cards,
        clips: catalog.clips,
        weather,
        localDate,
      }),
    };
  },
});

/**
 * Guide editor: proposes places from Wikivoyage as a draft for a person to
 * review. Nothing here is ever published automatically.
 */
export const draftGuide = internalAction({
  args: { citySlug: v.string() },
  returns: guideDraft,
  handler: async (ctx, { citySlug }): Promise<Infer<typeof guideDraft>> => {
    const city = await ctx.runQuery(internal.catalog.city, { citySlug });
    if (!city) throw new Error(`Unknown city "${citySlug}"`);

    const reader = createReader(ctx);
    const urls = city.guidePages.slice(0, GUIDE_PAGES);
    const pages: { url: string; markdown: string }[] = [];
    for (const url of urls) {
      const page = await reader.scrape(url);
      pages.push({ url, markdown: page.markdown });
    }
    if (pages.length === 0) throw new Error(`No guide pages for ${citySlug}`);

    const { editors } = await editorsFor(ctx, 1);
    const extraction = await editors.extractGuide(
      guidePrompt(
        city.name,
        pages.map(({ url, markdown }) => ({
          url,
          markdown: relevantSections(
            markdown,
            Math.floor(GUIDE_CHARS / pages.length),
          ),
        })),
      ),
    );
    const draft = verifyGuide(extraction, pages);
    await ctx.runMutation(internal.guides.saveDraft, { citySlug, draft });
    return draft;
  },
});
