/**
 * Contract between the audio engine (src/player) and the screens. The engine
 * exports `player: Player` and `usePlayer(): PlayerSnapshot`.
 */
import type {
  ChapterId,
  PronunciationClip,
  Track,
  TrackMode,
} from "../../shared/types";

export type PlayerStatus =
  "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export interface PlayerSnapshot {
  status: PlayerStatus;
  citySlug: string | null;
  editionId: string | null;
  mode: TrackMode;
  /** The track being played. Stays fixed if a newer edition is published. */
  track: Track | null;
  positionMs: number;
  durationMs: number;
  /** Index into track.segments, or -1. */
  segmentIndex: number;
  /** Index into the current segment's words, or -1. */
  wordIndex: number;
  /** Key of the pronunciation clip being replayed on demand. */
  clipKey: string | null;
  error: string | null;
}

export interface LoadRequest {
  citySlug: string;
  editionId: string;
  track: Track;
  autoplay: boolean;
  /** Lock-screen title. Defaults to "Discover <city>" or "<City> today". */
  title?: string;
  /** Lock-screen artwork URL, e.g. the city's hero photograph. */
  artwork?: string;
}

export interface Player {
  subscribe(listener: () => void): () => void;
  getSnapshot(): PlayerSnapshot;
  /** Download audio ahead of a tap, so playback starts at once. */
  preload(audioUrl: string): void;
  /** Must be safe to call synchronously from a click (autoplay rules). */
  load(request: LoadRequest): void;
  play(): void;
  pause(): void;
  toggle(): void;
  seek(positionMs: number): void;
  nextChapter(): void;
  previousChapter(): void;
  goToChapter(chapter: ChapterId): void;
  replaySentence(): void;
  /** Pauses the briefing, plays the recording, leaves the position alone. */
  playClip(
    clip: PronunciationClip,
    range?: { startMs: number; endMs: number },
  ): void;
  stopClip(): void;
  /** Stop everything and return to idle. */
  stop(): void;
}
