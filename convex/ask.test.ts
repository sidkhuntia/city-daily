// @vitest-environment edge-runtime
/** Who may ask, and who may read the answers. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { seedCity, SLUG } from "./test.fixtures";
import { setup } from "./test.setup";

const MINE = "session-mine-0000001";
const THEIRS = "session-theirs-00001";
const place = { kind: "guide" as const, slug: SLUG };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function seeded() {
  const t = setup();
  await seedCity(t);
  return t;
}

describe("asking", () => {
  test("a question is read back only by the browser that asked it", async () => {
    const t = await seeded();
    await t.mutation(api.ask.ask, {
      sessionId: MINE,
      place,
      text: "  Are the trams   running? ",
    });
    const mine = await t.query(api.ask.thread, {
      sessionId: MINE,
      placeKey: SLUG,
    });
    expect(mine).toMatchObject([
      { text: "Are the trams running?", status: "searching", answer: null },
    ]);
    expect(
      await t.query(api.ask.thread, { sessionId: THEIRS, placeKey: SLUG }),
    ).toEqual([]);
  });

  test("bad input is refused", async () => {
    const t = await seeded();
    const ask = (over: object) =>
      t.mutation(api.ask.ask, {
        sessionId: MINE,
        place,
        text: "Is it raining?",
        ...over,
      });
    await expect(ask({ text: "a" })).rejects.toThrow("3 to 300");
    await expect(ask({ text: "x".repeat(301) })).rejects.toThrow("3 to 300");
    await expect(
      ask({ place: { kind: "guide", slug: "nowhere" } }),
    ).rejects.toThrow("Unknown city");
    await expect(
      ask({
        place: {
          kind: "place",
          id: 1,
          name: "X",
          country: "Y",
          timezone: "Not/AZone",
          lat: 0,
          lng: 0,
        },
      }),
    ).rejects.toThrow("Unknown place");
  });

  test("one browser cannot ask without pause", async () => {
    const t = await seeded();
    const ask = () =>
      t.mutation(api.ask.ask, {
        sessionId: MINE,
        place,
        text: "Is it raining?",
      });
    for (let i = 0; i < 6; i++) await ask();
    await expect(ask()).rejects.toThrow("Try again in a minute");
  });

  test("only the asker can have an answer read aloud", async () => {
    const t = await seeded();
    const questionId = await t.mutation(api.ask.ask, {
      sessionId: MINE,
      place,
      text: "Is it raining?",
    });
    await t.mutation(internal.ask.finish, {
      questionId,
      answer: "No.",
      sources: [],
      pinKeys: [],
      followUps: [],
      unchecked: [],
    });
    const unspoken = (sessionId: string) =>
      t.query(internal.ask.unspoken, { sessionId, questionId });
    expect(await unspoken(THEIRS)).toBeNull();
    expect(await unspoken(MINE)).toBe("No.");
  });

  test("a late timeout does not undo an answer", async () => {
    const t = await seeded();
    const questionId = await t.mutation(api.ask.ask, {
      sessionId: MINE,
      place,
      text: "Is it raining?",
    });
    await t.mutation(internal.ask.finish, {
      questionId,
      answer: "No.",
      sources: [],
      pinKeys: [],
      followUps: [],
      unchecked: [],
    });
    await t.mutation(internal.ask.fail, { questionId });
    const [question] = await t.query(api.ask.thread, {
      sessionId: MINE,
      placeKey: SLUG,
    });
    expect(question.status).toBe("answered");
  });
});
