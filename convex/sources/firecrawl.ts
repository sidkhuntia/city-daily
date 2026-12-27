"use node";
/**
 * Firecrawl behind a 20-hour cache and a daily credit budget.
 * A scrape costs 1 credit and a search of up to 10 results costs 2.
 */
import Firecrawl from "firecrawl";
import { internal } from "../_generated/api";
import { env, type ActionCtx } from "../_generated/server";
import { HOUR_MS } from "../lib/time";
import { rateLimiter } from "../limits";

const CACHE_MS = 20 * HOUR_MS;
const SEARCH_RESULTS = 10;
/** A visitor's question is about now, so its search is only reused briefly. */
const ASK_CACHE_MS = HOUR_MS;
const ASK_RESULTS = 6;

export interface Page {
  url: string;
  title: string;
  markdown: string;
  publishedAt?: string;
  retrievedAt: number;
}

export interface NewsHit {
  url: string;
  title: string;
  snippet: string;
  date?: string;
}

export function createReader(ctx: ActionCtx) {
  const client = () => {
    if (!env.FIRECRAWL_API_KEY) {
      throw new Error("FIRECRAWL_API_KEY is not set: cannot read sources");
    }
    return new Firecrawl({ apiKey: env.FIRECRAWL_API_KEY });
  };

  const cached = async (key: string, maxAge = CACHE_MS): Promise<Page | null> =>
    await ctx.runQuery(internal.sources.pages.get, {
      url: key,
      since: Date.now() - maxAge,
    });

  const spend = async (credits: number) => {
    await rateLimiter.limit(ctx, "firecrawlCredits", {
      count: credits,
      throws: true,
    });
  };

  const remember = async (page: Page) => {
    await ctx.runMutation(internal.sources.pages.save, {
      url: page.url,
      title: page.title,
      markdown: page.markdown,
      retrievedAt: page.retrievedAt,
      ...(page.publishedAt ? { publishedAt: page.publishedAt } : {}),
    });
  };

  return {
    async scrape(url: string): Promise<Page> {
      const hit = await cached(url);
      if (hit) return hit;
      const firecrawl = client();
      await spend(1);
      const doc = await firecrawl.scrape(url, {
        formats: ["markdown"],
        onlyMainContent: true,
      });
      if (!doc.markdown) throw new Error(`Firecrawl read nothing at ${url}`);
      const page: Page = {
        url,
        title: doc.metadata?.title ?? url,
        markdown: doc.markdown.slice(0, 200_000),
        publishedAt: doc.metadata?.publishedTime,
        retrievedAt: Date.now(),
      };
      await remember(page);
      return page;
    },

    /**
     * Web search for one question. Firecrawl returns the passages of each page
     * that match the query, so no page needs scraping. Null when the day's
     * search allowance is used up.
     */
    async searchWeb(
      query: string,
    ): Promise<{ hits: NewsHit[]; retrievedAt: number } | null> {
      const key = `search:web:${query.toLowerCase()}`;
      const hit = await cached(key, ASK_CACHE_MS);
      if (hit) {
        return {
          hits: JSON.parse(hit.markdown) as NewsHit[],
          retrievedAt: hit.retrievedAt,
        };
      }
      const firecrawl = client();
      const { ok } = await rateLimiter.limit(ctx, "askSearches");
      if (!ok) return null;
      const found = await firecrawl.search(query, {
        sources: ["web"],
        limit: ASK_RESULTS,
        timeout: 20_000,
      });
      const hits = (found.web ?? []).flatMap((item) => {
        if (!("url" in item) || !item.url) return [];
        return [
          {
            url: item.url,
            title: item.title ?? item.url,
            snippet: item.description ?? "",
          },
        ];
      });
      const retrievedAt = Date.now();
      await remember({
        url: key,
        title: query,
        markdown: JSON.stringify(hits),
        retrievedAt,
      });
      return { hits, retrievedAt };
    },

    async searchNews(
      query: string,
    ): Promise<{ hits: NewsHit[]; retrievedAt: number }> {
      const key = `search:news:${query}`;
      const hit = await cached(key);
      if (hit) {
        return {
          hits: JSON.parse(hit.markdown) as NewsHit[],
          retrievedAt: hit.retrievedAt,
        };
      }
      const firecrawl = client();
      await spend(2);
      const found = await firecrawl.search(query, {
        sources: ["news"],
        limit: SEARCH_RESULTS,
        tbs: "qdr:w",
        highlights: false,
      });
      const hits = (found.news ?? []).flatMap((item) => {
        if (!("url" in item) || !item.url || !item.title) return [];
        return [
          {
            url: item.url,
            title: item.title,
            snippet: item.snippet ?? "",
            date: item.date,
          },
        ];
      });
      const retrievedAt = Date.now();
      await remember({
        url: key,
        title: query,
        markdown: JSON.stringify(hits),
        retrievedAt,
      });
      return { hits, retrievedAt };
    },
  };
}
