/**
 * Structured output contracts for the three editors. Every field is required
 * and optional values are nullable, which strict JSON-schema modes demand.
 */
import { z } from "zod";

export const newsSelection = z.object({
  stories: z.array(
    z.object({
      documentIndex: z.number().int().describe("Index of the document used"),
      headline: z.string(),
      summary: z
        .string()
        .describe("Your own words, one or two short spoken sentences"),
      excerpt: z
        .string()
        .describe("A short passage copied exactly from that document"),
      eventStart: z.string().nullable().describe("YYYY-MM-DD"),
      eventEnd: z.string().nullable().describe("YYYY-MM-DD"),
      pinKey: z.string().nullable(),
      scope: z.enum(["local", "national"]),
    }),
  ),
});

export const cityScript = z.object({
  teaser: z.string().describe("One line about today's lead story"),
  opening: z.string(),
  closing: z.string(),
  stories: z.array(
    z.object({
      key: z.string(),
      line: z.string(),
      affectsPinKey: z.string().nullable(),
      changeLine: z
        .string()
        .nullable()
        .describe(
          "What changes for the listener, if a guide place is affected",
        ),
      routeKey: z.string().nullable(),
    }),
  ),
  featuredCardKeys: z.array(z.string()),
});

const place = z.object({
  name: z.string().describe("Exactly as written on the page"),
  why: z.string().describe("Your own words, including one trade-off"),
  sourceUrl: z.string(),
});

export const guideExtraction = z.object({
  neighbourhoods: z.array(place),
  foods: z.array(place),
  transportTip: place.nullable(),
});

export type NewsSelection = z.infer<typeof newsSelection>;
export type CityScript = z.infer<typeof cityScript>;
export type GuideExtraction = z.infer<typeof guideExtraction>;

export const claimChecks = z.object({
  checks: z.array(
    z.object({
      key: z.string(),
      lineSupported: z.boolean(),
      changeSupported: z.boolean(),
    }),
  ),
});
export type ClaimChecks = z.infer<typeof claimChecks>;

/** The four editors, so tests can stand in for the model. */
export interface Editors {
  selectStories(prompt: string): Promise<NewsSelection>;
  writeScript(prompt: string): Promise<CityScript>;
  checkClaims(prompt: string): Promise<ClaimChecks>;
  extractGuide(prompt: string): Promise<GuideExtraction>;
}

export const sourceDocument = z.object({
  url: z.string(),
  title: z.string(),
  publisher: z.string(),
  publishedAt: z.string().nullable(),
  retrievedAt: z.string(),
  text: z.string(),
});

export type SourceDocument = z.infer<typeof sourceDocument>;
