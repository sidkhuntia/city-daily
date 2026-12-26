/** STUB: replaced by the audio engine workstream. */
import type { Player, PlayerSnapshot } from "./types";

const snapshot: PlayerSnapshot = {
  status: "idle",
  citySlug: null,
  editionId: null,
  mode: "discover",
  track: null,
  positionMs: 0,
  durationMs: 0,
  segmentIndex: -1,
  wordIndex: -1,
  clipKey: null,
  error: null,
};

const noop = () => {};

export const player: Player = {
  subscribe: () => noop,
  getSnapshot: () => snapshot,
  preload: noop,
  load: noop,
  play: noop,
  pause: noop,
  toggle: noop,
  seek: noop,
  nextChapter: noop,
  previousChapter: noop,
  goToChapter: noop,
  replaySentence: noop,
  playClip: noop,
  stopClip: noop,
  stop: noop,
};
