/** Pure map logic: where the camera should be, and route geometry. */
import type { LngLat } from "../../shared/types";
import type { CityMapProps } from "./types";

type Padding = CityMapProps["padding"];

/** Closest the camera goes to a narrated pin unless the track says otherwise. */
const PIN_ZOOM = 14.5;

export type CameraTarget =
  | {
      kind: "selected";
      id: string;
      center: LngLat;
    }
  | {
      kind: "view";
      id: string;
      center: LngLat;
      zoom: number;
      pitch: number;
      bearing: number;
    }
  | {
      kind: "route";
      id: string;
      bounds: [LngLat, LngLat];
      pitch: number;
      bearing: number;
    };

/**
 * What the camera should be looking at, or null to leave it where it is.
 * The id changes exactly when the camera has somewhere new to go.
 */
export function cameraTarget(
  props: Pick<
    CityMapProps,
    | "center"
    | "zoom"
    | "pins"
    | "activePinKey"
    | "selectedPinKey"
    | "route"
    | "camera"
    | "follow"
  >,
): CameraTarget | null {
  const { pins, camera, route } = props;
  const selected = pins.find((pin) => pin.key === props.selectedPinKey);
  if (selected) {
    return {
      kind: "selected",
      id: `selected:${selected.key}:${selected.coordinates.join()}`,
      center: selected.coordinates,
    };
  }
  if (!props.follow) return null;

  const pitch = camera?.pitch ?? 0;
  const bearing = camera?.bearing ?? 0;
  const view = (name: string, center: LngLat, zoom: number): CameraTarget => ({
    kind: "view",
    id: `${name}:${center.join()}:${zoom}:${pitch}:${bearing}`,
    center,
    zoom,
    pitch,
    bearing,
  });

  const active = pins.find((pin) => pin.key === props.activePinKey);
  if (active) {
    return view(
      `pin:${active.key}`,
      active.coordinates,
      camera?.zoom ?? Math.max(props.zoom, PIN_ZOOM),
    );
  }
  if (route && route.coordinates.length > 1) {
    return {
      kind: "route",
      id: `route:${route.key}:${pitch}:${bearing}`,
      bounds: lineBounds(route.coordinates),
      pitch,
      bearing,
    };
  }
  // A segment with no place keeps the view, unless it asks for a wider one.
  return camera ? view("city", props.center, camera.zoom ?? props.zoom) : null;
}

export function lineBounds(line: readonly LngLat[]): [LngLat, LngLat] {
  const lngs = line.map((point) => point[0]);
  const lats = line.map((point) => point[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

/** The first `fraction` (by length) of a line, for drawing it on. */
export function sliceLine(line: readonly LngLat[], fraction: number): LngLat[] {
  if (line.length < 2 || fraction >= 1) return [...line];
  // Longitude degrees shrink towards the poles.
  const squash = Math.cos((line[0][1] * Math.PI) / 180);
  const lengths = line
    .slice(1)
    .map((point, index) =>
      Math.hypot(
        (point[0] - line[index][0]) * squash,
        point[1] - line[index][1],
      ),
    );
  let left =
    Math.max(0, fraction) * lengths.reduce((sum, value) => sum + value, 0);
  const drawn: LngLat[] = [line[0]];
  for (let index = 0; index < lengths.length; index++) {
    const from = line[index];
    const to = line[index + 1];
    if (left >= lengths[index]) {
      drawn.push(to);
      left -= lengths[index];
      continue;
    }
    const part = lengths[index] === 0 ? 0 : left / lengths[index];
    drawn.push([
      from[0] + (to[0] - from[0]) * part,
      from[1] + (to[1] - from[1]) * part,
    ]);
    break;
  }
  return drawn;
}

/**
 * Overlay padding plus a margin, shrunk when it would leave no map to look at
 * (a tall bottom sheet on a short phone).
 */
export function cameraPadding(
  padding: Padding,
  width: number,
  height: number,
  margin = 0,
): Padding {
  const [left, right] = fit(padding.left, padding.right, width, margin);
  const [top, bottom] = fit(padding.top, padding.bottom, height, margin);
  return { top, right, bottom, left };
}

/** Keep at least 96px of clear map along one axis. */
function fit(
  start: number,
  end: number,
  size: number,
  margin: number,
): [number, number] {
  const a = Math.max(0, start) + margin;
  const b = Math.max(0, end) + margin;
  const room = Math.max(0, size - 96);
  if (a + b <= room || a + b === 0) return [a, b];
  const scale = room / (a + b);
  return [a * scale, b * scale];
}
