"use node";
/**
 * Collects a city's raw material: trusted pages, the notices they link to and
 * news search results. About 13 Firecrawl credits per city per day (2 searches,
 * 4 pages, 5 articles).
 */
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import type { SourceDocument } from "../editorial/schemas";
import { normalizeUrl, publisherFromUrl } from "../lib/urls";
import { cleanMarkdown, noticeLinks, parsePublished } from "./documents";
import { createReader } from "./firecrawl";

const MAX_SEARCHES = 2;
const MAX_PAGES = 4;
const MAX_DOCUMENTS = 14;
const MAX_ARTICLES = 5;
const ARTICLES_PER_PAGE = 2;
// Groq's free tier caps a request at 8,000 tokens, so every excerpt is short.
const PAGE_CHARS = 1500;
const ARTICLE_CHARS = 2600;
const SNIPPET_CHARS = 500;

export const documentFields = v.object({
  url: v.string(),
  title: v.string(),
  publisher: v.string(),
  publishedAt: v.union(v.string(), v.null()),
  retrievedAt: v.string(),
  text: v.string(),
});

export const gather = internalAction({
  args: { citySlug: v.string() },
  returns: v.array(documentFields),
  handler: async (ctx, { citySlug }): Promise<SourceDocument[]> => {
    const city = await ctx.runQuery(internal.catalog.city, { citySlug });
    if (!city) throw new Error(`Unknown city "${citySlug}"`);
    const reader = createReader(ctx);
    const failures: string[] = [];
    const documents: SourceDocument[] = [];

    // One blocked or broken source must not lose the whole edition.
    const attempt = async (label: string, read: () => Promise<void>) => {
      try {
        await read();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`${label}: ${message}`);
        failures.push(`${label}: ${message}`);
      }
    };

    const read = async (url: string, publisher: string, chars: number) => {
      const page = await reader.scrape(url);
      return {
        markdown: page.markdown,
        document: {
          url,
          title: page.title,
          publisher,
          publishedAt:
            parsePublished(page.publishedAt, page.retrievedAt) ?? null,
          retrievedAt: new Date(page.retrievedAt).toISOString(),
          text: cleanMarkdown(page.markdown).slice(0, chars),
        },
      };
    };

    let articles = 0;
    for (const source of city.trustedSources.slice(0, MAX_PAGES)) {
      await attempt(source.url, async () => {
        const page = await read(source.url, source.publisher, PAGE_CHARS);
        const links = noticeLinks(
          page.markdown,
          source.url,
          Math.min(ARTICLES_PER_PAGE, MAX_ARTICLES - articles),
        );
        let found = 0;
        for (const link of links) {
          await attempt(link, async () => {
            const article = await read(link, source.publisher, ARTICLE_CHARS);
            documents.push(article.document);
            found++;
          });
        }
        articles += found;
        // The index itself only repeats the headlines.
        if (found === 0) documents.push(page.document);
      });
    }

    for (const query of city.newsQueries.slice(0, MAX_SEARCHES)) {
      await attempt(query, async () => {
        const { hits, retrievedAt } = await reader.searchNews(query);
        for (const hit of hits) {
          documents.push({
            url: hit.url,
            title: hit.title,
            publisher: publisherFromUrl(hit.url),
            publishedAt: parsePublished(hit.date, retrievedAt) ?? null,
            retrievedAt: new Date(retrievedAt).toISOString(),
            text: hit.snippet.slice(0, SNIPPET_CHARS),
          });
        }
      });
    }

    if (documents.length === 0 && failures.length > 0) {
      throw new Error(`No source could be read. ${failures.join("; ")}`);
    }
    const seen = new Set<string>();
    return documents
      .filter((doc) => {
        const url = normalizeUrl(doc.url);
        if (seen.has(url)) return false;
        seen.add(url);
        return true;
      })
      .slice(0, MAX_DOCUMENTS);
  },
});
