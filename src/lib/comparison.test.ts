import { describe, expect, it } from "vitest";
import {
  budgetSummary,
  compareAreas,
  destinations,
  project,
  tradeoff,
} from "./comparison";
import { districts } from "./edinburgh";

describe("Edinburgh comparisons", () => {
  it("includes exact budget matches, supports no cap and handles no matches", () => {
    const one = (limit: string) => compareAreas(destinations[0], "one", limit);
    expect(one("1084")[0].balance).toBe(0);
    expect(budgetSummary(one("1084"))).toContain("2 of 5");
    expect(budgetSummary(one("1000"))).toContain("£30 over budget");
    expect(budgetSummary(one(""))).toContain("Stockbridge");
    expect(budgetSummary(one("1100"))).toContain("Leith");
    expect(
      budgetSummary(compareAreas(destinations[0], "two", "1100")),
    ).toContain("£282 over budget");
  });

  it("compares like-sized homes and counts both legs of each round trip", () => {
    const [leith, stockbridge] = compareAreas(destinations[0], "one", "");
    const report = tradeoff(leith, stockbridge, 3);
    expect(report).toContain("£148 less");
    expect(report).toContain("£1,776 a year");
    expect(report).toContain("36 min more");
    expect(tradeoff(stockbridge, leith, 3)).toBe(report);
    const [, , newington, , gorgie] = compareAreas(destinations[1], "two", "");
    expect(tradeoff(gorgie, newington, 5)).toContain("3 hr 30 min less");
    expect(
      tradeoff(
        newington,
        { ...gorgie, walk: newington.walk, rent: newington.rent },
        1,
      ),
    ).toContain("same time");
  });

  it("keeps every saved route inside the atlas, connecting the correct landmarks", () => {
    expect(destinations).toHaveLength(3);
    for (const target of destinations) {
      for (const area of districts) {
        const { minutes, metres, line } = target.walks[area.id];
        expect(minutes).toBeGreaterThan(0);
        expect(metres).toBeGreaterThan(0);
        for (const point of line) {
          const [x, y] = project(point);
          expect(x > 0 && x < 1200 && y > 0 && y < 800).toBe(true);
        }
        const [sx, sy] = project(area.center);
        const [tx, ty] = project([target.lon, target.lat]);
        const [ax, ay] = project(line[0]);
        const [bx, by] = project(line[line.length - 1]);
        expect(Math.hypot(sx - ax, sy - ay)).toBeLessThan(12);
        expect(Math.hypot(tx - bx, ty - by)).toBeLessThan(12);
      }
    }
  });
});
