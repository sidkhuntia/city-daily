/**
 * City Daily's cartography, drawn over OpenFreeMap's vector tiles (OpenMapTiles
 * schema): quiet land, water and parks, white streets, few labels, no 3D and no
 * point-of-interest icons. The app's own pins are the only icons on the map.
 */
import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";

export const TILE_SOURCE = "openmaptiles";
export const ROUTE_SOURCE = "route";

const COLOR = {
  land: "#F1F3EE",
  water: "#BCD5E3",
  shore: "#A8C5D6",
  park: "#D3E4C8",
  wood: "#C7DCBB",
  campus: "#EAEDE4",
  sand: "#EDEBDD",
  building: "#E4E7E0",
  buildingEdge: "#D7DBD3",
  road: "#FFFFFF",
  casing: "#D6DCD5",
  path: "#FFFFFF",
  rail: "#B9C1C0",
  ink: "#0F1B24",
  label: "#3D4C58",
  muted: "#5F6E78",
  waterLabel: "#44697F",
  parkLabel: "#4A6540",
  yellow: "#FFCF33",
} as const;

const REGULAR = ["Noto Sans Regular"];
const ITALIC = ["Noto Sans Italic"];
const BOLD = ["Noto Sans Bold"];

const NAME: ExpressionSpecification = [
  "coalesce",
  ["get", "name:latin"],
  ["get", "name"],
];

const MAJOR = ["motorway", "trunk", "primary", "secondary"];
const MINOR = ["tertiary", "minor", "service"];

function classIn(classes: string[]): ExpressionSpecification {
  return ["match", ["get", "class"], classes, true, false];
}

const NOT_TUNNEL: ExpressionSpecification = [
  "!=",
  ["get", "brunnel"],
  "tunnel",
];

/** Line width that grows with zoom: [z12, z15, z18]. */
function widths(
  z12: number,
  z15: number,
  z18: number,
): ExpressionSpecification {
  return [
    "interpolate",
    ["exponential", 1.4],
    ["zoom"],
    12,
    z12,
    15,
    z15,
    18,
    z18,
  ];
}

function road(
  id: string,
  classes: string[],
  color: string,
  width: ExpressionSpecification,
  minzoom: number,
): LayerSpecification {
  return {
    id,
    type: "line",
    source: TILE_SOURCE,
    "source-layer": "transportation",
    minzoom,
    filter: ["all", classIn(classes), NOT_TUNNEL],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": width },
  };
}

function area(
  id: string,
  sourceLayer: string,
  color: string,
  filter?: ExpressionSpecification,
): LayerSpecification {
  return {
    id,
    type: "fill",
    source: TILE_SOURCE,
    "source-layer": sourceLayer,
    ...(filter ? { filter } : {}),
    paint: { "fill-color": color },
  };
}

const HALO = { "text-halo-color": COLOR.land, "text-halo-width": 1.4 };

const routeKind = (kind: string): ExpressionSpecification => [
  "==",
  ["get", "kind"],
  kind,
];

function routeLine(
  id: string,
  kind: string,
  paint: Extract<LayerSpecification, { type: "line" }>["paint"],
): LayerSpecification {
  return {
    id,
    type: "line",
    source: ROUTE_SOURCE,
    filter: routeKind(kind),
    layout: { "line-cap": "round", "line-join": "round" },
    paint,
  };
}

/**
 * Highlighted lines, each kind drawn differently:
 * tram: yellow core in an ink casing. metro: solid blue in white.
 * procession: a soft glow with ember dots, like a line of torches.
 * walk: short ink dashes.
 */
const routeLayers: LayerSpecification[] = [
  routeLine("route-tram-casing", "tram", {
    "line-color": COLOR.ink,
    "line-width": widths(7, 10, 14),
  }),
  routeLine("route-tram", "tram", {
    "line-color": COLOR.yellow,
    "line-width": widths(3.5, 5.5, 8),
  }),
  routeLine("route-metro-casing", "metro", {
    "line-color": "#FFFFFF",
    "line-width": widths(7, 10, 14),
  }),
  routeLine("route-metro", "metro", {
    "line-color": "#2F5D8C",
    "line-width": widths(4, 6, 9),
  }),
  routeLine("route-procession-glow", "procession", {
    "line-color": COLOR.yellow,
    "line-width": widths(10, 17, 26),
    "line-opacity": 0.55,
    "line-blur": 3,
  }),
  routeLine("route-procession", "procession", {
    "line-color": "#B8431F",
    "line-width": widths(4, 6, 9),
    "line-dasharray": [0, 1.7],
  }),
  routeLine("route-walk-casing", "walk", {
    "line-color": "#FFFFFF",
    "line-width": widths(6, 9, 12),
    "line-opacity": 0.9,
  }),
  routeLine("route-walk", "walk", {
    "line-color": COLOR.ink,
    "line-width": widths(2.5, 3.5, 5),
    "line-dasharray": [1, 2],
  }),
];

const layers: LayerSpecification[] = [
  {
    id: "background",
    type: "background",
    paint: { "background-color": COLOR.land },
  },
  area("sand", "landcover", COLOR.sand, classIn(["sand"])),
  area(
    "campus",
    "landuse",
    COLOR.campus,
    classIn(["school", "university", "college", "hospital", "railway"]),
  ),
  area("grass", "landcover", COLOR.park, classIn(["grass", "farmland"])),
  area("wood", "landcover", COLOR.wood, classIn(["wood"])),
  area(
    "grounds",
    "landuse",
    COLOR.park,
    classIn(["cemetery", "pitch", "playground", "stadium", "zoo"]),
  ),
  area("water", "water", COLOR.water),
  {
    id: "shore",
    type: "line",
    source: TILE_SOURCE,
    "source-layer": "water",
    paint: { "line-color": COLOR.shore, "line-width": 0.8 },
  },
  {
    id: "waterway",
    type: "line",
    source: TILE_SOURCE,
    "source-layer": "waterway",
    filter: NOT_TUNNEL,
    layout: { "line-cap": "round" },
    paint: { "line-color": COLOR.water, "line-width": widths(1.2, 2.5, 6) },
  },
  {
    id: "building",
    type: "fill",
    source: TILE_SOURCE,
    "source-layer": "building",
    minzoom: 13.5,
    paint: {
      "fill-color": COLOR.building,
      "fill-outline-color": COLOR.buildingEdge,
      "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13.5, 0, 15, 1],
    },
  },
  area("pedestrian", "transportation", COLOR.road, [
    "all",
    ["==", ["geometry-type"], "Polygon"],
    classIn(["path", "pier", "bridge"]),
  ]),
  {
    id: "path",
    type: "line",
    source: TILE_SOURCE,
    "source-layer": "transportation",
    minzoom: 14.5,
    filter: ["all", classIn(["path", "track"]), NOT_TUNNEL],
    paint: {
      "line-color": COLOR.path,
      "line-width": widths(0.6, 1.4, 3),
      "line-dasharray": [2, 1.5],
    },
  },
  road("minor-casing", MINOR, COLOR.casing, widths(1.4, 6, 20), 12.5),
  road("major-casing", MAJOR, COLOR.casing, widths(4, 10, 26), 9),
  road("minor", MINOR, COLOR.road, widths(0.6, 4.2, 17), 12.5),
  road("major", MAJOR, COLOR.road, widths(2.4, 7.8, 23), 9),
  {
    id: "rail",
    type: "line",
    source: TILE_SOURCE,
    "source-layer": "transportation",
    minzoom: 11,
    filter: ["all", classIn(["rail", "transit"]), NOT_TUNNEL],
    paint: { "line-color": COLOR.rail, "line-width": widths(0.8, 1.2, 2) },
  },
  ...routeLayers,
  {
    id: "road-name",
    type: "symbol",
    source: TILE_SOURCE,
    "source-layer": "transportation_name",
    minzoom: 14,
    filter: classIn([...MAJOR, ...MINOR.slice(0, 2)]),
    layout: {
      "symbol-placement": "line",
      "text-field": NAME,
      "text-font": REGULAR,
      "text-size": 13,
      "symbol-spacing": 360,
    },
    paint: { "text-color": COLOR.muted, ...HALO },
  },
  {
    id: "water-name",
    type: "symbol",
    source: TILE_SOURCE,
    "source-layer": "water_name",
    layout: {
      "text-field": NAME,
      "text-font": ITALIC,
      "text-size": 14,
      "text-max-width": 7,
    },
    paint: {
      "text-color": COLOR.waterLabel,
      "text-halo-color": COLOR.water,
      "text-halo-width": 1,
    },
  },
  {
    id: "park-name",
    type: "symbol",
    source: TILE_SOURCE,
    "source-layer": "poi",
    minzoom: 13,
    filter: ["all", classIn(["park"]), ["<=", ["get", "rank"], 20]],
    layout: {
      "text-field": NAME,
      "text-font": ITALIC,
      "text-size": 13,
      "text-max-width": 7,
      "text-padding": 16,
    },
    paint: { "text-color": COLOR.parkLabel, ...HALO },
  },
  {
    id: "neighbourhood",
    type: "symbol",
    source: TILE_SOURCE,
    "source-layer": "place",
    minzoom: 11.5,
    filter: classIn(["suburb", "quarter", "neighbourhood"]),
    layout: {
      "text-field": NAME,
      "text-font": REGULAR,
      "text-size": 14,
      "text-letter-spacing": 0.03,
      "text-max-width": 7,
      "text-padding": 12,
    },
    paint: { "text-color": COLOR.label, ...HALO },
  },
  {
    id: "town",
    type: "symbol",
    source: TILE_SOURCE,
    "source-layer": "place",
    maxzoom: 14,
    filter: classIn(["city", "town", "village"]),
    layout: {
      "text-field": NAME,
      "text-font": BOLD,
      "text-size": 16,
      "text-max-width": 8,
    },
    paint: { "text-color": COLOR.ink, ...HALO },
  },
];

export const mapStyle: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    [TILE_SOURCE]: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
    },
    [ROUTE_SOURCE]: {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    },
  },
  layers,
};
