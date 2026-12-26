import { useSyncExternalStore } from "react";
import { player } from "./player";
import type { PlayerSnapshot } from "./types";

export function usePlayer(): PlayerSnapshot {
  return useSyncExternalStore(player.subscribe, player.getSnapshot);
}
