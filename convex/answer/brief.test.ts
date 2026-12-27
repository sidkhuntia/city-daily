import { describe, expect, test } from "vitest";
import {
  buildEvidence,
  checkReply,
  searchQuery,
  type Briefing,
  type Reply,
} from "./brief";

const NOW = Date.parse("2026-12-27T16:00:00Z");

const briefing: Briefing = {
  cityName: "Testburgh",
  country: "Scotland",
  timezone: "Europe/London",
  pins: [{ key: "square", name: "Old Square", description: "The square." }],
  stories: [],
  cards: [],
  weather: null,
  history: [],
};

const hits = [
  {
    url: "https://www.facebook.com/trams/posts/1",
    title: "A post",
    snippet: "Trams stop at 9.",
  },
  {
    url: "https://trams.example.org/notice",
    title: "Notice",
    snippet: "Trams stop at Old Square after 18:00 on 30 December.",
  },
];

const evidence = buildEvidence(
  "trams?",
  briefing,
  hits,
  "2026-12-27T16:00:00Z",
);

const reply = (answer: string, extra: Partial<Reply> = {}): Reply => ({
  answered: true,
  answer,
  sourceIds: [1],
  pinKeys: [],
  followUps: [],
  ...extra,
});

describe("answer desk", () => {
  test("social posts are never evidence", () => {
    expect(evidence.map((e) => e.publisher)).toEqual(["trams.example.org"]);
  });

  test("keeps only sources and places that exist", () => {
    const result = checkReply(
      reply("Trams stop at Old Square after six on 30 December [1].", {
        sourceIds: [1, 1, 9],
        pinKeys: ["square", "invented"],
      }),
      "trams?",
      briefing,
      evidence,
      NOW,
    );
    expect(result.sources.map((s) => s.url)).toEqual([hits[1].url]);
    expect(result.pinKeys).toEqual(["square"]);
    expect(result.answer).not.toContain("[1]");
    expect(result.unchecked).toEqual([]);
  });

  test("names the figures no source contains", () => {
    const result = checkReply(
      reply(
        "Trams stop at Old Square from Friday, and tickets cost 47 pounds.",
      ),
      "trams?",
      briefing,
      evidence,
      NOW,
    );
    expect(result.unchecked).toEqual(["47", "Friday"]);
  });

  test("a short follow-up is searched with the question before it", () => {
    const query = searchQuery(
      "And on Sunday?",
      {
        ...briefing,
        history: [{ text: "Are the trams running?", answer: "Yes." }],
      },
      NOW,
    );
    expect(query).toBe("Are the trams running? And on Sunday? Testburgh 2026");
  });

  test("a question about today is searched with today's date", () => {
    expect(searchQuery("What is on in Testburgh today?", briefing, NOW)).toBe(
      "What is on in Testburgh today? 27 December 2026",
    );
  });
});
