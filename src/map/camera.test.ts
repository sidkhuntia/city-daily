import { describe, expect, it } from "vitest";
import type { Pin, Route } from "../../shared/types";
import { cameraPadding, cameraTarget, lineBounds, sliceLine } from "./camera";

const source = { title: "t", url: "https://example.org", publisher: "p" };
const pin = (key: string, lng: number): Pin => ({
  key,
  name: key,
  kind: "station",
  coordinates: [lng, 55.95],
  description: "",
  source,
  coordinateSource: "test",
});
const route: Route = {
  key: "tram",
  name: "Tram",
  kind: "tram",
  coordinates: [
    [-3.22, 55.945],
    [-3.19, 55.955],
  ],
  source,
};

const base = {
  center: [-3.19, 55.95] as [number, number],
  zoom: 13,
  pins: [pin("waverley", -3.19), pin("meadows", -3.2)],
  activePinKey: "waverley",
  selectedPinKey: null,
  route: null,
  camera: null,
  follow: true,
};

describe("cameraTarget", () => {
  it("goes to the narrated pin, using the camera hints", () => {
    expect(cameraTarget(base)).toMatchObject({ kind: "view", zoom: 14.5 });
    expect(
      cameraTarget({ ...base, camera: { zoom: 16, pitch: 30 } }),
    ).toMatchObject({ zoom: 16, pitch: 30, bearing: 0 });
  });

  it("prefers the tapped pin, even when not following", () => {
    expect(
      cameraTarget({ ...base, selectedPinKey: "meadows", follow: false }),
    ).toMatchObject({ kind: "selected", center: [-3.2, 55.95] });
  });

  it("leaves the camera alone when not following", () => {
    expect(cameraTarget({ ...base, follow: false })).toBeNull();
  });

  it("fits a route only when there is no pin", () => {
    expect(cameraTarget({ ...base, route })?.kind).toBe("view");
    expect(cameraTarget({ ...base, route, activePinKey: null })).toMatchObject({
      kind: "route",
      bounds: [
        [-3.22, 55.945],
        [-3.19, 55.955],
      ],
    });
  });

  it("stays put for a segment with no place or hint", () => {
    expect(cameraTarget({ ...base, activePinKey: null })).toBeNull();
    expect(
      cameraTarget({ ...base, activePinKey: null, camera: { zoom: 12 } }),
    ).toMatchObject({ center: base.center, zoom: 12 });
  });

  it("keeps the same id for equal but new props", () => {
    expect(cameraTarget({ ...base, camera: { zoom: 15 } })?.id).toBe(
      cameraTarget({ ...base, pins: [...base.pins], camera: { zoom: 15 } })?.id,
    );
  });
});

describe("route geometry", () => {
  const line: [number, number][] = [
    [0, 0],
    [1, 0],
    [3, 0],
  ];

  it("slices by length", () => {
    expect(sliceLine(line, 0)).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(sliceLine(line, 0.5)).toEqual([
      [0, 0],
      [1, 0],
      [1.5, 0],
    ]);
    expect(sliceLine(line, 1)).toEqual(line);
  });

  it("finds bounds", () => {
    expect(lineBounds(line)).toEqual([
      [0, 0],
      [3, 0],
    ]);
  });
});

describe("cameraPadding", () => {
  const padding = { top: 80, right: 0, bottom: 420, left: 0 };

  it("adds a margin", () => {
    expect(cameraPadding(padding, 390, 844, 20)).toEqual({
      top: 100,
      right: 20,
      bottom: 440,
      left: 20,
    });
  });

  it("never swallows the whole map", () => {
    const shrunk = cameraPadding(padding, 390, 500);
    expect(shrunk.top + shrunk.bottom).toBeCloseTo(404);
    expect(shrunk.bottom).toBeGreaterThan(shrunk.top);
  });
});
