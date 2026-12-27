// @vitest-environment edge-runtime
/** Opening a walk: who may start one, and what the page is told. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setup } from "./test.setup";

const ME = "session-mine-0000001";
const KEY = "w945061630";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("opening a walk", () => {
  test("the first visitor starts it and the second one joins", async () => {
    const t = setup();
    const open = (sessionId: string) =>
      t.mutation(api.walks.open, { sessionId, key: KEY, kind: "visit" });
    expect(
      await t.query(api.walks.walk, { key: KEY, kind: "visit" }),
    ).toBeNull();
    await open(ME);
    await open("session-theirs-00001");
    const rows = await t.run((ctx) => ctx.db.query("walks").collect());
    expect(rows).toHaveLength(1);
    expect(
      await t.query(api.walks.walk, { key: KEY, kind: "visit" }),
    ).toMatchObject({ status: "queued", stops: [], track: null });
  });

  test("bad keys and sessions are refused", async () => {
    const t = setup();
    const open = (over: object) =>
      t.mutation(api.walks.open, {
        sessionId: ME,
        key: KEY,
        kind: "move",
        ...over,
      });
    await expect(open({ key: "../etc" })).rejects.toThrow("Unknown place");
    await expect(open({ sessionId: "x" })).rejects.toThrow("Invalid session");
  });

  test("one browser cannot order walks without pause", async () => {
    const t = setup();
    const open = (n: number) =>
      t.mutation(api.walks.open, {
        sessionId: ME,
        key: `w${n}`,
        kind: "visit",
      });
    let made = 0;
    await expect(
      (async () => {
        for (; made < 30; made++) await open(made + 1);
      })(),
    ).rejects.toThrow("a lot of new walks");
    expect(made).toBeGreaterThan(1);
  });

  test("a failed walk can be tried again, but not at once", async () => {
    const t = setup();
    const open = () =>
      t.mutation(api.walks.open, { sessionId: ME, key: KEY, kind: "visit" });
    const status = async () =>
      (await t.query(api.walks.walk, { key: KEY, kind: "visit" }))?.status;
    await open();
    await t.mutation(internal.walks.fail, {
      key: KEY,
      kind: "visit",
      error: "No map",
    });
    await open();
    expect(await status()).toBe("failed");
    vi.advanceTimersByTime(30_000);
    await open();
    expect(await status()).toBe("queued");
  });

  test("the front page lists only finished walks", async () => {
    const t = setup();
    await t.mutation(internal.walks.feature, {
      key: KEY,
      kind: "visit",
      order: 1,
    });
    expect(await t.query(api.walks.featured, {})).toEqual([]);
  });
});

describe("cleaning up", () => {
  test("old walks go, but the front page keeps its own", async () => {
    const t = setup();
    await t.mutation(api.walks.open, {
      sessionId: ME,
      key: "w1",
      kind: "visit",
    });
    await t.mutation(internal.walks.feature, {
      key: KEY,
      kind: "visit",
      order: 1,
    });
    vi.setSystemTime(Date.now() + 11 * 24 * 60 * 60 * 1000);
    await t.mutation(internal.maintenance.prune, {});
    const left = await t.run((ctx) => ctx.db.query("walks").collect());
    expect(left.map((w) => w.areaKey)).toEqual([KEY]);
  });
});
