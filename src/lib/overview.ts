import type { Nearby, Spot, WalkKind } from "../../shared/walk";

// Only compare the named places returned by the survey. Missing entries
// don't tell us whether a service exists.
export function overviewSpots(nearby: Nearby, kind: WalkKind): Spot[] {
  const nearest = (places: Spot[]) =>
    [...places].sort((a, b) => a.minutes - b.minutes)[0];
  const stop = nearest(nearby.stops);
  const park = nearest(nearby.services.filter((s) => s.kind === "park"));
  const daily = [
    stop,
    nearest(nearby.groceries.filter((s) => s.what === "Supermarket")) ??
      nearest(nearby.groceries),
    park,
    nearest(nearby.services.filter((s) => s.kind === "pharmacy")),
  ];
  const visit = [
    nearby.sights[0],
    nearby.food.find((s) => s.note) ?? nearby.food[0],
    park,
    stop,
  ];
  return (kind === "move" ? daily : visit).filter(
    (spot, i, all) =>
      spot && all.findIndex((other) => other?.key === spot.key) === i,
  );
}
