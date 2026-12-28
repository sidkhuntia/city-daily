import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { ChapterId, Pin, Route } from "../../shared/types";
import type {
  AreaView,
  Spot,
  WalkKind,
  WalkStop,
  WalkView,
} from "../../shared/walk";
import { player } from "../player/player";
import { sessionId } from "./session";

const KIND_KEY = "city-daily:kind";

/** Visiting or moving, remembered between walks in this browser. */
export function rememberedKind(): WalkKind {
  try {
    return localStorage.getItem(KIND_KEY) === "visit" ? "visit" : "move";
  } catch {
    return "move";
  }
}

export function rememberKind(kind: WalkKind) {
  try {
    localStorage.setItem(KIND_KEY, kind);
  } catch {
    // Storage is blocked: the choice lasts as long as the page.
  }
}

/** "alfama-lisbon-w945061630" ends in the area's key. */
export const areaKeyOf = (slug: string) =>
  /(?:^|-)([nwr]\d{1,15})$/.exec(slug)?.[1] ?? null;

/** What to call an area before its name is known. */
export const nameFromSlug = (slug: string) =>
  slug
    .replace(/-?[nwr]\d+$/, "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

/** Follows a walk live, and starts it when nobody has asked for it before. */
export function useWalk(key: string, kind: WalkKind) {
  const area = useQuery(api.walks.area, { key });
  const walk = useQuery(api.walks.walk, { key, kind });
  const open = useMutation(api.walks.open);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const missing = walk === null;

  useEffect(() => {
    if (!missing && attempt === 0) return;
    let live = true;
    open({ sessionId: sessionId(), key, kind }).then(
      () => live && setProblem(null),
      (error: unknown) =>
        live &&
        setProblem(
          error instanceof ConvexError
            ? String(error.data)
            : "The walk couldn’t be started. Check your connection and try again.",
        ),
    );
    return () => {
      live = false;
    };
  }, [missing, attempt, key, kind, open]);

  return {
    area,
    walk,
    problem,
    retry: () => setAttempt((n) => n + 1),
  };
}

export const walkSlug = (key: string) => `walk:${key}`;

/** Call synchronously from a click when `autoplay` is true. */
export function loadWalk(area: AreaView, walk: WalkView, autoplay: boolean) {
  if (!walk.track) return;
  player.load({
    citySlug: walkSlug(area.key),
    editionId: walk.editionId,
    track: walk.track,
    autoplay,
    title:
      walk.kind === "visit"
        ? `A walk in ${area.name}`
        : `Living in ${area.name}`,
    artwork: walk.stops.find((s) => s.media)?.media?.src,
  });
}

/** Position of a stop in the walk, or -1 for the opening. */
export const stopOf = (chapter: ChapterId | undefined) =>
  chapter?.startsWith("stop:") ? Number(chapter.slice(5)) : -1;

export function stopLabel(stops: WalkStop[], chapter: ChapterId): string {
  const index = stopOf(chapter);
  if (index < 0) return "Welcome";
  return stops[index]?.name ?? "Before you go";
}

const pin = (
  place: Pick<Spot, "key" | "name" | "kind" | "coordinates" | "what"> & {
    source?: Spot["source"];
  },
): Pin => ({
  key: place.key,
  name: place.name,
  kind: place.kind,
  coordinates: place.coordinates,
  description: place.what,
  source: place.source ?? {
    title: "OpenStreetMap",
    url: "https://www.openstreetmap.org/",
    publisher: "OpenStreetMap",
  },
  coordinateSource: "OpenStreetMap",
});

export const pinsOf = (places: (Spot | WalkStop)[]): Pin[] =>
  places
    .filter((p, i) => places.findIndex((o) => o.key === p.key) === i)
    .map(pin);

export const routeOf = (key: string, walk: WalkView): Route | null =>
  walk.route.length > 1
    ? {
        key: `walk-${key}-${walk.kind}`,
        name: "The walk",
        kind: "walk",
        coordinates: walk.route,
        source: {
          title: "Walking route",
          url: "https://routing.openstreetmap.de/",
          publisher: "OpenStreetMap",
        },
      }
    : null;

export const minutesText = (minutes: number) => `${minutes} min walk`;
