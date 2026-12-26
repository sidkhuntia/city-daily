import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { CityBundle, HomeCity } from "../../shared/types";
import { FIXTURES } from "./fixturesFlag";

export interface FixtureSource {
  home: HomeCity[] | undefined;
  city: (slug: string) => CityBundle | null | undefined;
}

let fixtures: FixtureSource | null = null;

export function setFixtures(source: FixtureSource) {
  fixtures = source;
}

/** `undefined` while loading, `[]` when no edition has been published. */
export function useHomeData(): HomeCity[] | undefined {
  const live = useQuery(api.public.home, FIXTURES ? "skip" : {});
  return FIXTURES ? fixtures?.home : live;
}

/** `undefined` while loading, `null` when the city has no edition. */
export function useCityData(slug: string): CityBundle | null | undefined {
  const live = useQuery(api.public.city, FIXTURES ? "skip" : { slug });
  return FIXTURES ? fixtures?.city(slug) : live;
}
