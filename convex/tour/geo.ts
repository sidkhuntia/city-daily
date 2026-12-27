/** Distances and walking order. Pure. */
import type { LngLat } from "../../shared/types";

const RAD = Math.PI / 180;

export function metresBetween(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * RAD * Math.cos(((a[1] + b[1]) / 2) * RAD);
  const y = (b[1] - a[1]) * RAD;
  return Math.hypot(x, y) * 6_371_000;
}

/** Streets bend, so a walk is about 1.3 times the straight line at 80 m a minute. */
export const walkMinutes = (a: LngLat, b: LngLat) =>
  Math.max(1, Math.round((metresBetween(a, b) * 1.3) / 80));

/**
 * The shortest order to visit every point, starting from `start` when given.
 * Tries every order, which is instant for the eight points a walk can have.
 */
export function shortestOrder<T extends { coordinates: LngLat }>(
  points: T[],
  start?: LngLat,
): T[] {
  let best = points;
  let bestLength = Infinity;
  const visit = (path: T[], left: T[], length: number) => {
    if (length >= bestLength) return;
    if (left.length === 0) {
      best = path;
      bestLength = length;
      return;
    }
    const from = path[path.length - 1]?.coordinates ?? start;
    for (const next of left) {
      visit(
        [...path, next],
        left.filter((p) => p !== next),
        length + (from ? metresBetween(from, next.coordinates) : 0),
      );
    }
  };
  visit([], points, 0);
  return best;
}
