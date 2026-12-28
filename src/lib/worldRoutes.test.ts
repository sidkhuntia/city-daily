import { it, expect } from "vitest";
import { readTimes, compareWeek } from "./worldRoutes";
import type { WorldPlace } from "./worldPlaces";

it("keeps the matrix aligned with districts and drops missing or distant routes", () => {
  const areas = ["a", "b", "c"].map((key) => ({ key }) as WorldPlace);
  expect(
    readTimes(areas, {
      durations: [[null], [400], [1200]],
      distances: [[null], [450], [1500]],
      sources: [{ distance: 0 }, { distance: 5 }, { distance: 550 }],
      destinations: [{ distance: 2 }],
    }),
  ).toEqual({ b: { minutes: 7, metres: 450 } });
});
it("compares the return trip only with two known walks", () => {
  expect(compareWeek("A", "B", 3, 15, 26)).toContain("1 hr 6 min");
  expect(compareWeek("A", "B", 1, undefined, 30)).toContain("needs");
  expect(compareWeek("A", "B", 1, 25, 15)).toContain("From B");
});
