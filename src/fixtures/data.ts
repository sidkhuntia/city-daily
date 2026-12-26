/**
 * DESIGN FIXTURES ONLY. Invented copy and sources for laying out screens in the
 * dev server. Nothing here is real content and none of it ships.
 */
import type {
  Card,
  Chapter,
  CityBundle,
  HomeCity,
  MediaAsset,
  Pin,
  Segment,
  SourceRef,
  Track,
  TrackMode,
  Weather,
  Word,
} from "../../shared/types";
import type { FixtureSource } from "../lib/data";
import { dateIn } from "../lib/format";
import { silence } from "./silence";

const source: SourceRef = {
  title: "Design fixture, not a real source",
  url: "https://example.org/fixture",
  publisher: "Fixture Gazette",
  publishedAt: "2026-12-26",
  retrievedAt: "2026-12-27T07:00:00Z",
};
const src = (slug: string): SourceRef => ({
  ...source,
  url: `${source.url}/${slug}`,
});

function asset(key: string, path: string, alt: string): MediaAsset {
  return {
    key,
    src: `/media/${path}.webp`,
    srcSmall: `/media/${path}-small.webp`,
    width: 1600,
    height: 1067,
    alt,
    author: "Fixture Photographer",
    sourceUrl: "https://example.org/photo",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    modifications: "Cropped and resized",
  };
}

const media: Record<string, MediaAsset> = Object.fromEntries(
  [
    asset("hero", "edinburgh/hero", "Edinburgh Old Town from Calton Hill"),
    asset("waverley", "edinburgh/waverley", "Waverley station roof"),
    asset("meadows", "edinburgh/meadows", "Tree-lined path across the Meadows"),
    asset("tram", "edinburgh/tram", "An Edinburgh tram in the city centre"),
    asset(
      "stockbridge",
      "edinburgh/stockbridge",
      "Painted houses in Stockbridge",
    ),
    asset("leith", "edinburgh/leith", "The Shore at Leith"),
  ].map((a) => [a.key, a]),
);

const pin = (
  key: string,
  name: string,
  kind: Pin["kind"],
  coordinates: [number, number],
  description: string,
  mediaKey?: string,
): Pin => ({
  key,
  name,
  kind,
  coordinates,
  description,
  mediaKey,
  source: src(key),
  coordinateSource: "fixture",
});

const pins: Pin[] = [
  pin(
    "waverley",
    "Waverley station",
    "station",
    [-3.1892, 55.952],
    "The main station, in the valley between the Old Town and the New Town.",
    "waverley",
  ),
  pin(
    "meadows",
    "The Meadows",
    "event",
    [-3.1915, 55.9412],
    "A wide park just south of the Old Town.",
    "meadows",
  ),
  pin(
    "westend",
    "West End tram stop",
    "station",
    [-3.211, 55.9495],
    "Where airport trams will turn back during the celebrations.",
    "tram",
  ),
  pin(
    "stockbridge",
    "Stockbridge",
    "neighbourhood",
    [-3.2092, 55.9588],
    "Village streets and a Sunday market, a gentle walk downhill from the centre.",
    "stockbridge",
  ),
  pin(
    "leith",
    "Leith",
    "neighbourhood",
    [-3.1702, 55.9757],
    "The old port, with good food and a longer tram ride in.",
    "leith",
  ),
  pin(
    "grassmarket",
    "Grassmarket",
    "food",
    [-3.1955, 55.9475],
    "Pubs and cafés under the castle rock.",
    "hero",
  ),
];

const card = (
  key: string,
  chapter: Chapter,
  title: string,
  summary: string,
  pinKey: string,
  mediaKey: string,
  order: number,
): Card => ({
  key,
  chapter,
  title,
  summary,
  narration: summary,
  pinKey,
  mediaKey,
  source: src(key),
  order,
});

const cards: Card[] = [
  card(
    "c-meadows",
    "today",
    "Torches set off from the Meadows",
    "Thousands will carry torches through the Old Town on Tuesday, so expect closed streets.",
    "meadows",
    "meadows",
    1,
  ),
  card(
    "c-waverley",
    "getting-around",
    "Arrive at Waverley",
    "You step out right between the Old Town and the New Town; most first-day sights are a walk away.",
    "waverley",
    "waverley",
    2,
  ),
  card(
    "c-westend",
    "getting-around",
    "Catch the airport tram at the West End",
    "From Wednesday evening the tram you would normally catch at St Andrew Square stops elsewhere.",
    "westend",
    "tram",
    3,
  ),
  card(
    "c-stockbridge",
    "stay",
    "Stockbridge",
    "Calm and pretty, though you will climb a hill on the way back from town.",
    "stockbridge",
    "stockbridge",
    4,
  ),
  card(
    "c-leith",
    "stay",
    "Leith",
    "Better value and very good food, but about twenty minutes out by tram.",
    "leith",
    "leith",
    5,
  ),
  card(
    "c-grass",
    "eat",
    "Cullen skink near the Grassmarket",
    "A thick smoked haddock soup, the warmest lunch you can order in December.",
    "grassmarket",
    "hero",
    6,
  ),
  card(
    "c-living",
    "living",
    "What a room costs",
    "A fixture figure with its area and period would be quoted here, from an official source.",
    "leith",
    "leith",
    7,
  ),
];

function words(text: string, startMs: number, endMs: number): Word[] {
  const parts = text.split(" ");
  const total = parts.reduce((n, p) => n + p.length + 2, 0);
  let at = startMs;
  return parts.map((part) => {
    const length = ((endMs - startMs - 200) * (part.length + 2)) / total;
    const word = {
      text: part,
      startMs: Math.round(at),
      endMs: Math.round(at + length),
    };
    at += length;
    return word;
  });
}

type Line = [Chapter, number, string, Partial<Segment>];

function track(mode: TrackMode, lines: Line[]): Track {
  let at = 0;
  const segments = lines.map(([chapter, length, text, extra], i): Segment => {
    const startMs = at;
    at += length;
    return {
      id: `${mode}-${i}`,
      chapter,
      speaker: "host",
      text,
      startMs,
      endMs: at,
      words: words(text, startMs, at),
      sources: [src(extra.pinKey ?? "welcome")],
      ...extra,
    };
  });
  // `&broken=1` points at a file that is not audio, to lay out the error state.
  const broken = new URLSearchParams(window.location.search).has("broken");
  return {
    mode,
    audioUrl: broken ? "/not-audio.mp3" : silence(at),
    durationMs: at,
    segments,
  };
}

const todayLines: Line[] = [
  [
    "today",
    4000,
    "Welcome to Edinburgh. You picked quite a week.",
    { mediaKey: "hero" },
  ],
  [
    "today",
    7000,
    "On Tuesday the 29th, thousands will carry torches through the Old Town, setting off near the Meadows.",
    { pinKey: "meadows", routeKey: "procession" },
  ],
  [
    "today",
    6000,
    "Expect a cold, grey afternoon with light rain, so bring a proper coat.",
    {},
  ],
];

const discoverLines: Line[] = [
  todayLines[0],
  [
    "getting-around",
    6000,
    "You will probably arrive at Waverley station, in the dip between the old and new towns.",
    { pinKey: "waverley", clipKey: undefined },
  ],
  todayLines[1],
  [
    "getting-around",
    8000,
    "From Wednesday evening, airport trams will stop at the West End for the celebrations, not at St Andrew Square.",
    { pinKey: "westend", routeKey: "tram" },
  ],
  [
    "stay",
    7000,
    "For somewhere calm, try Stockbridge. It is pretty, and the walk back into town is all uphill.",
    { pinKey: "stockbridge" },
  ],
  [
    "stay",
    6000,
    "Leith is better value and eats well, about twenty minutes out by tram.",
    { pinKey: "leith" },
  ],
  [
    "eat",
    7000,
    "Near the Grassmarket, order Cullen skink, a thick smoked haddock soup that suits December.",
    { pinKey: "grassmarket" },
  ],
  [
    "living",
    6000,
    "And if you are thinking of staying longer, rents are best compared by postcode area.",
    { pinKey: "leith" },
  ],
];

const clip = (key: string, accent: string) => ({
  key,
  place: "Waverley",
  accent,
  audioUrl: silence(2000),
  durationMs: 2000,
  transcript: "The next train leaves from Waverley.",
  words: [],
  nameStartMs: 200,
  nameEndMs: 1200,
  pinKey: "waverley",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  sourceUrl: "https://example.org/dataset",
  attribution: "Fixture speech dataset",
});

const weather = (temperatureC: number, code: number): Weather => ({
  temperatureC,
  code,
  highC: temperatureC + 2,
  lowC: temperatureC - 3,
  precipitationChance: 60,
  retrievedAt: "2026-12-27T07:00:00Z",
  days: [],
});

const OTHERS: [string, string, string, number, number, string][] = [
  [
    "cardiff",
    "Cardiff",
    "Wales",
    8,
    3,
    "The winter market is in its last days, and the castle opens late.",
  ],
  [
    "london",
    "London",
    "England",
    9,
    2,
    "Part of the Northern line rests this week. Here is the way round.",
  ],
  [
    "glasgow",
    "Glasgow",
    "Scotland",
    5,
    45,
    "A foggy start, and a free ceilidh by the Clyde on Wednesday.",
  ],
  [
    "belfast",
    "Belfast",
    "Northern Ireland",
    7,
    80,
    "Showers, then a clear evening for a walk by the Titanic slipways.",
  ],
  [
    "york",
    "York",
    "England",
    3,
    71,
    "A dusting of snow on the walls and shorter opening hours.",
  ],
];

export function fixtureSource(count: number): FixtureSource {
  const now = Date.now();
  const edition = (slug: string, teaser: string) => ({
    id: `fixture-${slug}`,
    localDate: dateIn("Europe/London", now),
    publishedAt: now,
    teaser,
  });
  const edinburgh: CityBundle = {
    city: {
      slug: "edinburgh",
      name: "Edinburgh",
      country: "Scotland",
      timezone: "Europe/London",
      center: [-3.1938, 55.952],
      zoom: 13.2,
      heroMediaKey: "hero",
      order: 1,
    },
    edition: {
      ...edition(
        "edinburgh",
        "Torches through the Old Town on Tuesday, and the airport tram moves to the West End.",
      ),
      tracks: [track("discover", discoverLines), track("today", todayLines)],
    },
    pins,
    cards,
    stories: [],
    routes: [
      {
        key: "tram",
        name: "Airport tram",
        kind: "tram",
        coordinates: [
          [-3.239, 55.945],
          [-3.211, 55.9495],
          [-3.1995, 55.9515],
          [-3.193, 55.9546],
        ],
        source: src("tram"),
      },
      {
        key: "procession",
        name: "Torchlight procession",
        kind: "procession",
        coordinates: [
          [-3.1915, 55.9412],
          [-3.191, 55.9465],
          [-3.19, 55.95],
          [-3.1825, 55.9535],
        ],
        source: src("procession"),
      },
    ],
    media,
    clips: [
      clip("scot", "Scottish"),
      clip("eng", "Southern English"),
      clip("welsh", "Welsh"),
    ],
    weather: weather(4, 61),
  };

  const others: CityBundle[] = OTHERS.map(
    ([slug, name, country, temperature, code, teaser], i) => ({
      ...edinburgh,
      city: {
        ...edinburgh.city,
        slug,
        name,
        country,
        heroMediaKey: "hero",
        order: i + 2,
      },
      edition: { ...edition(slug, teaser), tracks: edinburgh.edition.tracks },
      media: {
        ...media,
        hero: asset("hero", `${slug}/hero`, `${name} city view`),
      },
      weather: weather(temperature, code),
    }),
  );

  const bundles = [edinburgh, ...others].slice(
    0,
    Math.max(0, Math.min(6, count)),
  );

  const home: HomeCity[] = bundles.map((bundle) => ({
    city: bundle.city,
    hero: bundle.media.hero,
    weather: bundle.weather,
    edition: {
      ...bundle.edition,
      tracks: bundle.edition.tracks.map(({ mode, audioUrl, durationMs }) => ({
        mode,
        audioUrl,
        durationMs,
      })),
    },
  }));

  // `&loading=1` never answers, to lay out the skeletons.
  if (new URLSearchParams(window.location.search).has("loading")) {
    return { home: undefined, city: () => undefined };
  }
  return {
    home,
    city: (slug) => bundles.find((b) => b.city.slug === slug) ?? null,
  };
}
