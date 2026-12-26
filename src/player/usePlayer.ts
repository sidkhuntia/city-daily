import { useSyncExternalStore } from "react";
import { player } from "./player";
import type { PlayerSnapshot } from "./types";

const subscribe = (listener: () => void) => player.subscribe(listener);
const getSnapshot = () => player.getSnapshot();

export function usePlayer(): PlayerSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot);
}
