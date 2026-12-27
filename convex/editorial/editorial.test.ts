/**
 * The Mastra workflow and agents, run for real. The model is stood in for by
 * fake editors, or by a local OpenAI-compatible server for the agents.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, test } from "vitest";
import { composeScripts } from "../lib/compose";
import { createEditors } from "./agents";
import { writeEditionCopy } from "./editionWorkflow";
import { relevantSections, verifyGuide } from "./guideDesk";
import { chooseModel } from "./model";
import { verifySelection } from "./newsDesk";
import type { CityScript, Editors, NewsSelection } from "./schemas";

const doc = (
  url: string,
  text: string,
  publishedAt: string | null = "2026-12-27",
) => ({
  url,
  title: "Council notice",
  publisher: "Testburgh Council",
  publishedAt,
  retrievedAt: "2026-12-28T06:00:00Z",
  text,
});

const documents = [
  doc(
    "https://council.example/trams",
    "Trams will terminate at Old Square from 29 December until 31 December.",
  ),
  doc(
    "https://news.example/national",
    "Parliament debates rail fares across the whole country this week.",
  ),
  doc(
    "https://news.example/fair",
    "The winter fair closed for the season on 20 December after a busy run.",
  ),
  doc(
    "https://other.example/trams?utm_source=x",
    "Old Square becomes the last tram stop from 29 December.",
  ),
];

type Pick = NewsSelection["stories"][number];

const pick = (documentIndex: number, over: Partial<Pick> = {}): Pick => ({
  documentIndex,
  headline: "Trams stop early at Old Square",
  summary: "Your tram now ends its run at Old Square for a few days.",
  excerpt: "Trams will terminate at Old Square from 29 December",
  eventStart: "2026-12-29",
  eventEnd: "2026-12-31",
  pinKey: "square",
  scope: "local",
  ...over,
});

const context = { today: "2026-12-28", pinKeys: ["square"] };

describe("news desk", () => {
  const run = (...stories: Pick[]) =>
    verifySelection({ stories }, documents, context);
  const reason = (story: Pick) => run(story).rejected[0]?.reason;

  test("keeps a current local story with our URL, not the model's", () => {
    const { stories } = run(pick(0, { pinKey: "made-up" }));
    expect(stories).toHaveLength(1);
    expect(stories[0].source.url).toBe(documents[0].url);
    expect(stories[0]).not.toHaveProperty("pinKey");
  });

  test("rejects national, past, invented and copied stories", () => {
    expect(reason(pick(1, { scope: "national" }))).toBe("national news");
    expect(
      reason(
        pick(2, {
          excerpt: "The winter fair closed for the season on 20 December",
          headline: "Winter fair",
          summary: "The fair has wrapped up.",
          eventStart: "2026-12-20",
          eventEnd: null,
        }),
      ),
    ).toBe("event is over (2026-12-20)");
    expect(reason(pick(0, { excerpt: "Trams are cancelled all week" }))).toBe(
      "excerpt is not a short passage of the source",
    );
    expect(
      reason(
        pick(0, {
          summary: "Trams will terminate at Old Square from 29 December",
        }),
      ),
    ).toBe("summary copies the publisher's wording");
    expect(reason(pick(0, { eventEnd: "2027-01-15" }))).toBe(
      "event date is not in the source",
    );
    expect(reason(pick(0, { summary: "About 500 trams stop early." }))).toBe(
      "states n:500, not found in the source",
    );
    expect(reason(pick(9))).toBe("cites a document that does not exist");
  });

  test("rejects the same news told twice", () => {
    const { stories, rejected } = run(
      pick(0),
      pick(3, {
        excerpt: "Old Square becomes the last tram stop from 29 December",
        eventEnd: null,
      }),
    );
    expect(stories).toHaveLength(1);
    expect(rejected[0].reason).toBe("duplicate");
  });
});

const goodScript: CityScript = {
  teaser: "Trams stop early this week",
  opening: "Welcome to Testburgh. You picked a busy week.",
  closing: "Enjoy your time here.",
  stories: [
    {
      key: "trams-stop-early-at-old-square",
      line: "The council says trams will finish at Old Square from the 29th.",
      affectsPinKey: "square",
      changeLine: "So catch your tram at Old Square.",
      routeKey: "nowhere",
    },
  ],
  featuredCardKeys: ["soup"],
};

const desk = {
  cityName: "Testburgh",
  localDate: "2026-12-28",
  documents,
  pins: [{ key: "square", name: "Old Square", kind: "landmark" }],
  cards: [{ key: "soup", chapter: "eat", title: "Soup" }],
  routes: [],
};

describe("edition workflow", () => {
  test("selects, verifies, writes and links a story to a place", async () => {
    const prompts: string[] = [];
    const editors: Editors = {
      selectStories: async (prompt) => {
        prompts.push(prompt);
        return { stories: [pick(0)] };
      },
      writeScript: async (prompt) => {
        prompts.push(prompt);
        return goodScript;
      },
      checkClaims: async () => ({
        checks: [
          {
            key: "trams-stop-early-at-old-square",
            lineSupported: true,
            changeSupported: true,
          },
        ],
      }),
      extractGuide: async () => {
        throw new Error("unused");
      },
    };

    const copy = await writeEditionCopy(editors, desk);

    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("trams-stop-early-at-old-square");
    expect(copy.stories[0]).toMatchObject({
      affectsPinKey: "square",
      impact: "So catch your tram at Old Square.",
    });
    expect(copy.spoken[0].routeKey).toBeUndefined();

    const scripts = composeScripts({
      ...copy,
      cards: [{ key: "soup", chapter: "eat", order: 1 }],
      clips: [{ key: "clip", pinKey: "square" }],
      weather: null,
      localDate: desk.localDate,
    });
    expect(
      scripts.discover.map((l) => l.clipKey ?? l.cardKey ?? "host"),
    ).toEqual(["host", "host", "clip", "host", "soup", "host"]);
    expect(scripts.today.every((l) => !l.cardKey)).toBe(true);
  });

  test("drops advice the standards editor cannot find in the source", async () => {
    const editors: Editors = {
      selectStories: async () => ({ stories: [pick(0)] }),
      writeScript: async () => goodScript,
      checkClaims: async () => ({
        checks: [
          {
            key: "trams-stop-early-at-old-square",
            lineSupported: true,
            changeSupported: false,
          },
        ],
      }),
      extractGuide: async () => {
        throw new Error("unused");
      },
    };

    const copy = await writeEditionCopy(editors, desk);

    expect(copy.spoken[0].changeLine).toBeUndefined();
    expect(copy.stories[0].affectsPinKey).toBeUndefined();
  });

  test("asks once for a fix, then replaces unsupported lines", async () => {
    const drafts: string[] = [];
    const editors: Editors = {
      selectStories: async () => ({ stories: [pick(0)] }),
      writeScript: async (prompt) => {
        drafts.push(prompt);
        return {
          ...goodScript,
          opening: "Welcome. Expect 90,000 visitors on Friday.",
          stories: [{ ...goodScript.stories[0], line: "Trams stop at 5pm." }],
        };
      },
      checkClaims: async () => ({
        checks: [
          {
            key: "trams-stop-early-at-old-square",
            lineSupported: true,
            changeSupported: true,
          },
        ],
      }),
      extractGuide: async () => {
        throw new Error("unused");
      },
    };

    const copy = await writeEditionCopy(editors, desk);

    expect(drafts).toHaveLength(2);
    expect(drafts[1]).toContain("was rejected");
    expect(copy.opening).toBe("Welcome to Testburgh. It is Monday the 28th.");
    expect(copy.spoken[0].line).toBe(
      "Testburgh Council reports: Your tram now ends its run at Old Square for a few days.",
    );
  });
});

/** Answers every chat completion with `content`, streamed or not. */
async function fakeProvider(content: unknown) {
  const requests: { model: string; messages: unknown[] }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const parsed = JSON.parse(body);
      requests.push(parsed);
      const base = { id: "1", created: 0, model: parsed.model };
      const message = { role: "assistant", content: JSON.stringify(content) };
      if (!parsed.stream) {
        response.setHeader("Content-Type", "application/json");
        response.end(
          JSON.stringify({
            ...base,
            object: "chat.completion",
            choices: [{ index: 0, message, finish_reason: "stop" }],
          }),
        );
        return;
      }
      response.setHeader("Content-Type", "text/event-stream");
      for (const choice of [
        { index: 0, delta: message, finish_reason: null },
        { index: 0, delta: {}, finish_reason: "stop" },
      ]) {
        const chunk = {
          ...base,
          object: "chat.completion.chunk",
          choices: [choice],
        };
        response.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
      response.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    requests,
    url: `http://127.0.0.1:${port}/v1`,
    close: () => server.close(),
  };
}

describe("Mastra agents", () => {
  test("return schema-checked objects from an OpenAI-compatible API", async () => {
    const provider = await fakeProvider({ stories: [pick(0)] });
    const editors = createEditors({
      providerId: "fake",
      modelId: "model",
      url: provider.url,
      apiKey: "test",
    });
    await expect(editors.selectStories("Documents")).resolves.toEqual({
      stories: [pick(0)],
    });
    expect(JSON.stringify(provider.requests[0].messages)).toContain(
      "news editor",
    );
    // The same answer does not satisfy the city editor's schema.
    await expect(editors.writeScript("Stories")).rejects.toThrow();
    provider.close();
  }, 30_000);
});

describe("model choice", () => {
  test("prefers Groq, then Gemini, and allows an override", () => {
    expect(chooseModel({ GROQ_API_KEY: "g" })).toMatchObject({
      providerId: "groq",
      modelId: "openai/gpt-oss-120b",
    });
    expect(
      chooseModel({
        GOOGLE_GENERATIVE_AI_API_KEY: "k",
        EDITORIAL_MODEL: "gemini-x",
      }),
    ).toMatchObject({ providerId: "google", modelId: "gemini-x" });
    expect(() => chooseModel({})).toThrow("No LLM key");
  });
});

describe("guide desk", () => {
  test("keeps only places named on the cited page", () => {
    const pages = [
      { url: "https://wiki.example/a", markdown: "Leith has good pubs." },
    ];
    const place = (name: string) => ({
      name,
      why: "why",
      sourceUrl: pages[0].url,
    });
    const draft = verifyGuide(
      {
        neighbourhoods: [place("Leith"), place("Atlantis")],
        foods: [{ ...place("pubs"), sourceUrl: "https://elsewhere.example" }],
        transportTip: null,
      },
      pages,
    );
    expect(draft.neighbourhoods.map((p) => p.name)).toEqual(["Leith"]);
    expect(draft.foods).toEqual([]);
  });

  test("keeps the sections that matter", () => {
    const page = "Intro\n## History\nold\n## Eat\nsoup\n## Sleep\nbeds";
    expect(relevantSections(page, 1000)).toBe("## Eat\nsoup\n\n## Sleep\nbeds");
  });
});
