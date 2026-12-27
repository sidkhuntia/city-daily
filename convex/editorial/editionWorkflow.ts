"use node";
/**
 * The Mastra workflow behind one generated edition:
 * select stories → verify them → write the script → fact-check the script.
 */
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import type { StoryDoc } from "../schema";
import type { SpokenStory } from "../lib/compose";
import { ungroundedFacts } from "../lib/grounding";
import { spokenDate } from "../lib/time";
import { verifySelection } from "./newsDesk";
import {
  newsPrompt,
  scriptPrompt,
  type EditionContext,
  claimPrompt,
} from "./prompts";
import {
  cityScript,
  newsSelection,
  sourceDocument,
  type CityScript,
  type Editors,
} from "./schemas";

export interface EditionCopy {
  teaser: string;
  opening: string;
  closing: string;
  stories: StoryDoc[];
  spoken: SpokenStory[];
  featuredCardKeys: string[];
}

const contextSchema = z.object({
  cityName: z.string(),
  localDate: z.string(),
  documents: z.array(sourceDocument),
  pins: z.array(
    z.object({ key: z.string(), name: z.string(), kind: z.string() }),
  ),
  cards: z.array(
    z.object({
      key: z.string(),
      chapter: z.string(),
      title: z.string(),
      pinKey: z.string().optional(),
    }),
  ),
  routes: z.array(
    z.object({ key: z.string(), name: z.string(), kind: z.string() }),
  ),
});

const copySchema = z.object({
  teaser: z.string(),
  opening: z.string(),
  closing: z.string(),
  stories: z.array(z.custom<StoryDoc>()),
  spoken: z.array(z.custom<SpokenStory>()),
  featuredCardKeys: z.array(z.string()),
});

const verifiedSchema = z.object({ stories: z.array(z.custom<StoryDoc>()) });

/** What a story may say: its own fields, dates and today's date. */
function storyProblems(
  text: string,
  stories: StoryDoc[],
  localDate: string,
): string[] {
  return ungroundedFacts(text, {
    texts: stories.flatMap((s) => [
      s.headline,
      s.summary,
      s.sourceExcerpt,
      s.source.title,
      s.source.publisher,
    ]),
    dates: [
      localDate,
      ...stories.flatMap((s) =>
        [s.eventStart, s.eventEnd].filter((d): d is string => !!d),
      ),
    ],
  });
}

function draftProblems(
  draft: CityScript,
  stories: StoryDoc[],
  localDate: string,
): string[] {
  const check = (label: string, text: string, cited: StoryDoc[]) =>
    storyProblems(text, cited, localDate).map(
      (fact) => `${label} says ${fact}, which the source does not.`,
    );
  return [
    ...check("opening", draft.opening, stories),
    ...check("closing", draft.closing, stories),
    ...check("teaser", draft.teaser, stories),
    ...draft.stories.flatMap((line) =>
      check(
        `story ${line.key}`,
        `${line.line} ${line.changeLine ?? ""}`,
        stories.filter((s) => s.key === line.key),
      ),
    ),
  ];
}

/** A web address does not read well aloud. */
const attribution = (publisher: string) =>
  publisher.includes(".") ? "Local news reports" : `${publisher} reports`;

/** Replaces anything still unsupported with a line built from verified data. */
export function settleDraft(
  draft: CityScript,
  stories: StoryDoc[],
  context: Pick<EditionContext, "cityName" | "localDate" | "pins" | "routes">,
): EditionCopy {
  const { localDate, cityName } = context;
  const pinKeys = new Set(context.pins.map((p) => p.key));
  const routeKeys = new Set(context.routes.map((r) => r.key));
  const supported = (text: string, cited: StoryDoc[]) =>
    text.trim() !== "" && storyProblems(text, cited, localDate).length === 0;

  const linked: StoryDoc[] = [];
  const spoken = stories.map((story): SpokenStory => {
    const line = draft.stories.find((l) => l.key === story.key);
    const changeLine =
      line?.changeLine && supported(line.changeLine, [story])
        ? line.changeLine
        : undefined;
    const affectsPinKey =
      changeLine && line?.affectsPinKey && pinKeys.has(line.affectsPinKey)
        ? line.affectsPinKey
        : undefined;
    linked.push({
      ...story,
      ...(affectsPinKey ? { affectsPinKey, impact: changeLine } : {}),
    });
    return {
      key: story.key,
      line:
        line && supported(line.line, [story])
          ? line.line
          : `${attribution(story.source.publisher)}: ${story.summary}`,
      ...(affectsPinKey ? { changeLine } : {}),
      ...(line?.routeKey && routeKeys.has(line.routeKey)
        ? { routeKey: line.routeKey }
        : {}),
    };
  });

  const lead = linked[0]?.headline ?? `A short briefing for ${cityName}`;
  return {
    teaser: supported(draft.teaser, stories) ? draft.teaser : lead,
    opening: supported(draft.opening, stories)
      ? draft.opening
      : `Welcome to ${cityName}. It is ${spokenDate(localDate)}.`,
    closing: supported(draft.closing, stories)
      ? draft.closing
      : `Enjoy your time in ${cityName}.`,
    stories: linked,
    spoken,
    featuredCardKeys: draft.featuredCardKeys,
  };
}

/**
 * Numbers can be checked by code; "use this station instead" cannot, so a second
 * editor reads each claim against its source. If it cannot, no advice is given.
 */
async function checkedByStandards(
  editors: Editors,
  context: z.infer<typeof contextSchema>,
  stories: StoryDoc[],
  draft: CityScript,
  pauseMs: number,
): Promise<CityScript> {
  if (stories.length === 0) return draft;
  await new Promise((resolve) => setTimeout(resolve, pauseMs));
  const checks = await editors
    .checkClaims(claimPrompt(context, stories, draft.stories))
    .then((result) => result.checks)
    .catch(() => []);
  return {
    ...draft,
    stories: draft.stories.map((spoken) => {
      const check = checks.find((c) => c.key === spoken.key);
      return {
        ...spoken,
        line: check?.lineSupported === false ? "" : spoken.line,
        changeLine: check?.changeSupported ? spoken.changeLine : null,
      };
    }),
  };
}

export async function writeEditionCopy(
  editors: Editors,
  context: z.infer<typeof contextSchema>,
  pauseMs = 0,
): Promise<EditionCopy> {
  const selectStories = createStep({
    id: "select-stories",
    inputSchema: contextSchema,
    outputSchema: newsSelection,
    execute: async ({ inputData }) =>
      inputData.documents.length === 0
        ? { stories: [] }
        : editors.selectStories(newsPrompt(inputData)),
  });

  const verifyStories = createStep({
    id: "verify-stories",
    inputSchema: newsSelection,
    outputSchema: verifiedSchema,
    execute: async (params) => {
      const { inputData } = params;
      const init = params.getInitData<z.infer<typeof contextSchema>>();
      const { stories, rejected } = verifySelection(inputData, init.documents, {
        today: init.localDate,
        pinKeys: init.pins.map((p) => p.key),
      });
      for (const r of rejected) {
        console.log(`Dropped story "${r.headline}": ${r.reason}`);
      }
      return { stories };
    },
  });

  const writeScript = createStep({
    id: "write-script",
    inputSchema: verifiedSchema,
    outputSchema: cityScript,
    execute: async (params) =>
      editors.writeScript(
        scriptPrompt(
          params.getInitData<z.infer<typeof contextSchema>>(),
          params.inputData.stories,
        ),
      ),
  });

  const factCheck = createStep({
    id: "fact-check",
    inputSchema: cityScript,
    outputSchema: copySchema,
    execute: async (params) => {
      const init = params.getInitData<z.infer<typeof contextSchema>>();
      const { stories } = params.getStepResult(verifyStories);
      let draft = params.inputData;
      const problems = draftProblems(draft, stories, init.localDate);
      if (problems.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
        draft = await editors.writeScript(
          scriptPrompt(init, stories, problems),
        );
      }
      return settleDraft(
        await checkedByStandards(editors, init, stories, draft, pauseMs),
        stories,
        init,
      );
    },
  });

  const workflow = createWorkflow({
    id: "city-edition",
    inputSchema: contextSchema,
    outputSchema: copySchema,
  })
    .then(selectStories)
    .then(verifyStories)
    .sleep(pauseMs)
    .then(writeScript)
    .then(factCheck)
    .commit();

  const run = await workflow.createRun();
  const result = await run.start({ inputData: context });
  if (result.status !== "success") {
    const cause = result.status === "failed" ? result.error : result.status;
    throw new Error(
      `Editorial workflow did not finish: ${cause instanceof Error ? cause.message : JSON.stringify(cause)}`,
    );
  }
  return result.result;
}
