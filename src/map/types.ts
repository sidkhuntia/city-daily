/** Contract between the map (src/map) and the screens. */
import type { Camera, LngLat, Pin, Route } from "../../shared/types";

export interface CityMapProps {
  center: LngLat;
  zoom: number;
  pins: Pin[];
  /** Pin the narration is talking about. Other pins recede. */
  activePinKey: string | null;
  /** Pin the listener tapped. Takes precedence over the narration. */
  selectedPinKey: string | null;
  /** Highlighted line, e.g. a tram route or procession. */
  route: Route | null;
  camera: Camera | null;
  /** When true the camera follows activePinKey. */
  follow: boolean;
  onSelectPin: (key: string) => void;
  /** The listener dragged or zoomed the map themselves. */
  onUserInteract: () => void;
  /** Pixels covered by overlays, so the active pin stays visible. */
  padding: { top: number; right: number; bottom: number; left: number };
}
