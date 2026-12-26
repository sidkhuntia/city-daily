import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
} from "maplibre-gl";
// MapLibre 6 looks for its worker beside its own module, which bundling moves.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import { cameraPadding, cameraTarget, sliceLine } from "./camera";
import { createPinElement, updatePinElement } from "./pins";
import { mapStyle, ROUTE_SOURCE, TILE_SOURCE } from "./style";
import type { CityMapProps } from "./types";

setWorkerUrl(workerUrl);

/** Give up waiting for the first tile after this long (it can still arrive). */
const TILE_TIMEOUT_MS = 10_000;
const ATTRIBUTION_MS = 5_000;
const DRAW_MS = 900;
/** Room around a fitted route. */
const ROUTE_MARGIN = 48;

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function CityMap(props: CityMapProps) {
  const { pins, activePinKey, selectedPinKey, route, padding } = props;
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const latest = useRef(props);
  /** Last camera target applied, so re-renders never restart a flight. */
  const applied = useRef<string | null>(null);
  const shownCity = useRef<string | null>(null);
  const shownPadding = useRef("");
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    latest.current = props;
  });

  const retry = () => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  /** Move to whatever the latest props ask for. */
  const moveCamera = useCallback((force = false) => {
    const map = mapRef.current;
    if (!map) return;
    const now = latest.current;
    const { clientWidth, clientHeight } = map.getContainer();
    const around = cameraPadding(now.padding, clientWidth, clientHeight);
    const space = Object.values(around).join();
    const moved = shownPadding.current !== space;
    shownPadding.current = space;

    // A new city is a cut, not a flight across the country.
    const city = now.center.join();
    const cut = shownCity.current !== city;
    if (cut) {
      shownCity.current = city;
      applied.current = null;
      map.jumpTo({
        center: now.center,
        zoom: now.zoom,
        pitch: 0,
        bearing: 0,
        padding: around,
      });
    }

    const target = cameraTarget(now);
    if (!target) {
      applied.current = null;
      // Overlays changed with no place to show: keep the view clear of them.
      if (now.follow && (moved || force)) map.jumpTo({ padding: around });
      return;
    }
    const id = `${target.id}|${space}`;
    if (!force && applied.current === id) return;
    applied.current = id;
    const still = cut || reducedMotion();

    if (target.kind === "route") {
      map.fitBounds(target.bounds, {
        padding: cameraPadding(
          now.padding,
          clientWidth,
          clientHeight,
          ROUTE_MARGIN,
        ),
        absolutePadding: true,
        pitch: target.pitch,
        bearing: target.bearing,
        maxZoom: 16,
        duration: still ? 0 : 1300,
      });
      return;
    }

    const view =
      target.kind === "view"
        ? {
            center: target.center,
            zoom: target.zoom,
            pitch: target.pitch,
            bearing: target.bearing,
            padding: around,
          }
        : {
            center: target.center,
            zoom: Math.max(map.getZoom(), 14),
            padding: around,
          };
    if (still) {
      map.jumpTo(view);
      return;
    }
    const from = map.project(map.getCenter());
    const to = map.project(target.center);
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const duration = Math.round(Math.min(1600, 900 + distance * 0.35));
    if (target.kind === "view") map.flyTo({ ...view, duration });
    else map.easeTo({ ...view, duration: 900 });
  }, []);

  // The map itself.
  useEffect(() => {
    const element = container.current!;
    const initial = latest.current;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: element,
        style: mapStyle,
        center: initial.center,
        zoom: initial.zoom,
        minZoom: 8,
        maxZoom: 18,
        maxPitch: 45,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        locale: { "Map.Title": "Map canvas" },
      });
    } catch {
      // No WebGL 2. The show carries on without a map.
      queueMicrotask(() => setFailed(true));
      return;
    }
    mapRef.current = map;
    shownCity.current = null;
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");
    // The credit is readable for a few seconds, then folds behind its button.
    const fold = window.setTimeout(() => {
      const credit = element.querySelector(".maplibregl-ctrl-attrib");
      credit?.classList.remove("maplibregl-compact-show");
      credit?.removeAttribute("open");
    }, ATTRIBUTION_MS);

    let hasTiles = false;
    const giveUp = () => {
      if (!hasTiles) setFailed(true);
    };
    const timeout = window.setTimeout(giveUp, TILE_TIMEOUT_MS);
    map.on("error", giveUp);
    map.on("sourcedata", (event) => {
      if (hasTiles || event.sourceId !== TILE_SOURCE || !event.tile) return;
      hasTiles = true;
      setFailed(false);
    });

    // Only gestures carry an originalEvent; our own flights do not.
    const touched = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) latest.current.onUserInteract();
    };
    map.on("dragstart", touched);
    map.on("zoomstart", touched);
    map.on("rotatestart", touched);
    map.on("pitchstart", touched);
    map.on("resize", () => {
      // Re-centre for the new size, if the camera is being steered at all.
      if (applied.current !== null || latest.current.follow) moveCamera(true);
    });

    // Focusing an off-screen pin must not scroll the clipped map container.
    const unscroll = (event: Event) => {
      const scrolled = event.target as HTMLElement;
      scrolled.scrollTop = 0;
      scrolled.scrollLeft = 0;
    };
    element.addEventListener("scroll", unscroll, true);

    const markerStore = markers.current;
    return () => {
      window.clearTimeout(timeout);
      window.clearTimeout(fold);
      element.removeEventListener("scroll", unscroll, true);
      markerStore.forEach((marker) => marker.remove());
      markerStore.clear();
      mapRef.current = null;
      map.remove();
    };
  }, [attempt, moveCamera]);

  // Try again by itself when the connection returns.
  useEffect(() => {
    if (!failed) return;
    const again = () => {
      setFailed(false);
      setAttempt((value) => value + 1);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [failed]);

  // Pins, kept by key so focus survives new data.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const wanted = new Set(pins.map((pin) => pin.key));
    markers.current.forEach((marker, key) => {
      if (wanted.has(key)) return;
      marker.remove();
      markers.current.delete(key);
    });
    const current = selectedPinKey ?? activePinKey;
    const hasCurrent = current !== null && wanted.has(current);
    for (const pin of pins) {
      let marker = markers.current.get(pin.key);
      if (!marker) {
        const button = createPinElement();
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          latest.current.onSelectPin(pin.key);
        });
        button.addEventListener("focus", () => {
          if (!button.matches(":focus-visible")) return;
          const at = markers.current.get(pin.key)?.getLngLat();
          if (at && !map.getBounds().contains(at)) map.panTo(at);
        });
        marker = new Marker({ element: button }).setLngLat(pin.coordinates);
        updatePinElement(button, pin, {
          current: false,
          selected: false,
          dimmed: false,
        });
        marker.addTo(map);
        markers.current.set(pin.key, marker);
      }
      marker.setLngLat(pin.coordinates);
      updatePinElement(marker.getElement(), pin, {
        current: pin.key === current,
        selected: pin.key === selectedPinKey,
        dimmed: hasCurrent && pin.key !== current,
      });
    }
  }, [pins, activePinKey, selectedPinKey, attempt]);

  // The highlighted line, drawn on from its start.
  const routeId = route
    ? `${route.key}:${route.kind}:${route.coordinates.join(";")}`
    : "";
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const line = latest.current.route;
    let frame = 0;
    let startedAt: number | null = null;

    const set = (source: GeoJSONSource, fraction: number) => {
      void source.setData({
        type: "FeatureCollection",
        features:
          line && line.coordinates.length > 1
            ? [
                {
                  type: "Feature",
                  properties: { kind: line.kind },
                  geometry: {
                    type: "LineString",
                    coordinates: sliceLine(line.coordinates, fraction),
                  },
                },
              ]
            : [],
      });
    };

    const draw = () => {
      const source = map.getSource<GeoJSONSource>(ROUTE_SOURCE);
      if (!source) return;
      map.off("styledata", draw);
      if (!line || reducedMotion()) {
        set(source, 1);
        return;
      }
      const step = (time: number) => {
        startedAt ??= time;
        const progress = Math.min(1, (time - startedAt) / DRAW_MS);
        set(source, 1 - (1 - progress) ** 3);
        if (progress < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    if (map.getSource(ROUTE_SOURCE)) draw();
    else map.on("styledata", draw);
    return () => {
      map.off("styledata", draw);
      cancelAnimationFrame(frame);
    };
  }, [routeId, attempt]);

  // The camera. cameraTarget decides whether anything actually changed.
  useEffect(() => {
    moveCamera();
  });

  const clear = {
    "--citymap-top": `${padding.top}px`,
    "--citymap-right": `${padding.right}px`,
    "--citymap-bottom": `${padding.bottom}px`,
    "--citymap-left": `${padding.left}px`,
  } as CSSProperties;

  return (
    <div className="citymap" style={clear} role="region" aria-label="City map">
      <div ref={container} className="citymap-canvas" />
      {failed && (
        <div className="citymap-fallback">
          <div role="status">
            <p>The map didn’t load. The audio carries on without it.</p>
            <button type="button" onClick={retry}>
              Try the map again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
