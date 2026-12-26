/** The app's single player, wired to the browser. */
import { createPlayer } from "./engine";
import type { Player } from "./types";

export const player: Player = createPlayer({
  createAudio: () => new Audio(),
  fetch: (url) => fetch(url),
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
  mediaSession:
    typeof navigator !== "undefined" && "mediaSession" in navigator
      ? navigator.mediaSession
      : null,
  createMetadata: (init) =>
    typeof MediaMetadata === "undefined" ? null : new MediaMetadata(init),
});
