/** Trims guidebook pages for the guide editor and checks what it returns. */
import type { Infer } from "convex/values";
import type { guideDraft } from "../schema";
import { normalizeText } from "../lib/text";
import type { GuideExtraction } from "./schemas";

const RELEVANT =
  /district|neighbou?rhood|area|orientation|get around|eat|drink|sleep/i;
const SECTION_CHARS = 3500;

/** Keeps the sections about areas, food, beds and transport. */
export function relevantSections(markdown: string, maxChars: number): string {
  const sections = markdown.split(/\n(?=#{1,3} )/);
  const kept = sections
    .filter((s) => RELEVANT.test(s.split("\n", 1)[0]))
    .map((s) => s.slice(0, SECTION_CHARS));
  return (kept.length > 0 ? kept.join("\n\n") : markdown).slice(0, maxChars);
}

/** Drops any place whose exact name is not on the page it cites. */
export function verifyGuide(
  extraction: GuideExtraction,
  pages: { url: string; markdown: string }[],
): Infer<typeof guideDraft> {
  const cited = (place: { name: string; sourceUrl: string }) => {
    const page = pages.find((p) => p.url === place.sourceUrl);
    return (
      !!page &&
      place.name.trim().length > 1 &&
      normalizeText(page.markdown).includes(normalizeText(place.name))
    );
  };
  return {
    neighbourhoods: extraction.neighbourhoods.filter(cited).slice(0, 3),
    foods: extraction.foods.filter(cited).slice(0, 3),
    transportTip:
      extraction.transportTip && cited(extraction.transportTip)
        ? extraction.transportTip
        : null,
  };
}
