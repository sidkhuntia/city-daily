/**
 * The audio engine. The briefing's <audio> element is the only clock: every
 * value in the snapshot is derived from it. A second element plays
 * pronunciation recordings, and the two never sound at once.
 *
 * Plain media elements (not Web Audio) so playback survives a locked screen.
 */
import { CHAPTERS, type PronunciationClip } from "../../shared/types";
import {
  CAPTION_LEAD_MS,
  chapterStart,
  clampPosition,
  locate,
  nextChapterStart,
  previousChapterStart,
  replaySentenceStart,
} from "./timeline";
import type { LoadRequest, Player, PlayerSnapshot } from "./types";

/** The slice of HTMLAudioElement the engine uses. */
export interface AudioLike {
  src: string;
  currentTime: number;
  preload: string;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly readyState: number;
  readonly error: { code: number } | null;
  play(): Promise<void>;
  pause(): void;
  load(): void;
  removeAttribute(name: string): void;
  addEventListener(type: string, listener: () => void): void;
}

export interface PlayerEnv {
  createAudio(): AudioLike;
  fetch(url: string): Promise<{ ok: boolean; blob(): Promise<Blob> }>;
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
  mediaSession: MediaSession | null;
  createMetadata(init: MediaMetadataInit): MediaMetadata | null;
}

interface ActiveClip {
  key: string;
  remoteUrl: string;
  startMs: number;
  /** null plays to the end of the file. */
  endMs: number | null;
}

/** How often the published position moves while playing. */
const POSITION_STEP_MS = 100;
const MAX_CACHED = 12;
const HAVE_METADATA = 1;
const HAVE_FUTURE_DATA = 3;

const LOAD_ERROR =
  "The audio couldn't load. Check your connection and try again.";
const CLIP_ERROR = "That recording couldn't play.";

const IDLE: PlayerSnapshot = {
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

function errorName(error: unknown): string {
  return typeof error === "object" && error !== null && "name" in error
    ? String(error.name)
    : "";
}

function mimeFor(url: string): string {
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith(".wav")) return "audio/wav";
  if (path.endsWith(".ogg") || path.endsWith(".opus")) return "audio/ogg";
  if (path.endsWith(".m4a") || path.endsWith(".mp4")) return "audio/mp4";
  return "audio/mpeg";
}

function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function createPlayer(env: PlayerEnv): Player {
  const listeners = new Set<() => void>();
  let snapshot = IDLE;

  // Briefing.
  let audio: AudioLike | null = null;
  let request: LoadRequest | null = null;
  let source = "";
  /** Bumped whenever the source changes, to ignore stale promises. */
  let generation = 0;
  let wantsPlay = false;
  let buffering = false;
  let hasEnded = false;
  let failure: string | null = null;
  let notice: string | null = null;
  /** A position to apply once the element knows its duration. */
  let pendingSeekMs: number | null = null;

  // Pronunciation recordings.
  let clipAudio: AudioLike | null = null;
  let clip: ActiveClip | null = null;
  let clipSource = "";
  let clipToken = 0;
  let resumeAfterClip = false;

  let frame: number | null = null;
  let handlersInstalled = false;
  let metadataKey = "";

  const cache = new Map<string, { blobUrl: string | null }>();

  // ---------------------------------------------------------------- cache

  function cachedUrl(url: string): string {
    return cache.get(url)?.blobUrl ?? url;
  }

  function forget(url: string) {
    const entry = cache.get(url);
    if (entry?.blobUrl) env.revokeObjectURL(entry.blobUrl);
    cache.delete(url);
  }

  function trimCache() {
    for (const [url, entry] of cache) {
      if (cache.size <= MAX_CACHED) return;
      if (entry.blobUrl === source || entry.blobUrl === clipSource) continue;
      forget(url);
    }
  }

  function preload(url: string) {
    if (!url || cache.has(url)) return;
    const entry: { blobUrl: string | null } = { blobUrl: null };
    cache.set(url, entry);
    void (async () => {
      try {
        const response = await env.fetch(url);
        if (!response.ok) throw new Error("preload failed");
        let blob = await response.blob();
        // A missing file can come back as the app's HTML page.
        if (blob.type.startsWith("text/")) throw new Error("not audio");
        if (!blob.type.startsWith("audio/")) {
          blob = new Blob([blob], { type: mimeFor(url) });
        }
        if (cache.get(url) !== entry) return;
        entry.blobUrl = env.createObjectURL(blob);
        trimCache();
      } catch {
        // Playback falls back to the remote URL; a later preload may retry.
        if (cache.get(url) === entry) cache.delete(url);
      }
    })();
  }

  // ------------------------------------------------------------- derived

  function durationMs(): number {
    if (!request) return 0;
    if (request.track.durationMs > 0) return request.track.durationMs;
    const seconds = audio?.duration ?? 0;
    return Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0;
  }

  function positionMs(): number {
    if (!request || !audio) return 0;
    if (hasEnded) return durationMs();
    if (pendingSeekMs !== null) return pendingSeekMs;
    return clampPosition(Math.round(audio.currentTime * 1000), durationMs());
  }

  function status(): PlayerSnapshot["status"] {
    if (!request) return "idle";
    if (failure) return "error";
    if (hasEnded) return "ended";
    if (wantsPlay) return buffering ? "loading" : "playing";
    return "paused";
  }

  function compute(): PlayerSnapshot {
    if (!request) {
      return {
        ...IDLE,
        mode: snapshot.mode,
        clipKey: clip?.key ?? null,
        error: notice,
      };
    }
    const position = positionMs();
    return {
      status: status(),
      citySlug: request.citySlug,
      editionId: request.editionId,
      mode: request.track.mode,
      track: request.track,
      positionMs: position,
      durationMs: durationMs(),
      ...locate(request.track, position + CAPTION_LEAD_MS),
      clipKey: clip?.key ?? null,
      error: failure ?? notice,
    };
  }

  function publish(force = false) {
    const next = compute();
    const step = next.status === "playing" ? POSITION_STEP_MS : 1;
    const changed =
      force ||
      (Object.keys(next) as (keyof PlayerSnapshot)[]).some((key) =>
        key === "positionMs"
          ? Math.abs(next.positionMs - snapshot.positionMs) >= step
          : next[key] !== snapshot[key],
      );
    if (changed) {
      const statusChanged = next.status !== snapshot.status;
      const clipChanged = next.clipKey !== snapshot.clipKey;
      snapshot = next;
      syncMediaSession(force || statusChanged || clipChanged);
      for (const listener of [...listeners]) listener();
    }
    scheduleFrame();
  }

  function scheduleFrame() {
    const running =
      (wantsPlay && audio !== null && !audio.paused) ||
      (clip !== null && clipAudio !== null && !clipAudio.paused);
    if (running && frame === null) {
      frame = env.requestFrame(() => {
        frame = null;
        checkClipEnd();
        publish();
      });
    } else if (!running && frame !== null) {
      env.cancelFrame(frame);
      frame = null;
    }
  }

  // ------------------------------------------------------- media session

  function syncMediaSession(updatePosition: boolean) {
    const session = env.mediaSession;
    if (!session) return;
    try {
      const chapter = request?.track.segments[snapshot.segmentIndex]?.chapter;
      const key = request
        ? `${request.editionId}:${request.track.mode}:${chapter ?? ""}`
        : "";
      if (key !== metadataKey) {
        metadataKey = key;
        session.metadata = request
          ? env.createMetadata({
              title:
                request.title ??
                (request.track.mode === "today"
                  ? `${titleFromSlug(request.citySlug)} today`
                  : `Discover ${titleFromSlug(request.citySlug)}`),
              artist: "City Daily",
              album: CHAPTERS.find((item) => item.id === chapter)?.label ?? "",
              artwork: request.artwork ? [{ src: request.artwork }] : [],
            })
          : null;
      }
      session.playbackState =
        wantsPlay || clip ? "playing" : request ? "paused" : "none";
      if (updatePosition && request && durationMs() > 0) {
        session.setPositionState?.({
          duration: durationMs() / 1000,
          position: snapshot.positionMs / 1000,
          playbackRate: 1,
        });
      }
    } catch {
      // Lock-screen extras are optional; never let them break playback.
    }
  }

  function installMediaHandlers() {
    const session = env.mediaSession;
    if (!session || handlersInstalled) return;
    handlersInstalled = true;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => play()],
      ["pause", () => pause()],
      ["stop", () => pause()],
      ["previoustrack", () => previousChapter()],
      ["nexttrack", () => nextChapter()],
      [
        "seekto",
        (details) => {
          if (details.seekTime !== undefined) seek(details.seekTime * 1000);
        },
      ],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this browser.
      }
    }
  }

  // ------------------------------------------------------------ briefing

  function element(): AudioLike {
    if (audio) return audio;
    const created = env.createAudio();
    created.preload = "auto";
    audio = created;

    created.addEventListener("play", () => {
      if (!request || created.paused) return;
      // Started from outside (hardware key): adopt it, and silence any clip.
      wantsPlay = true;
      if (clip) endClip(false);
      publish();
    });
    created.addEventListener("playing", () => {
      if (!wantsPlay) {
        created.pause();
        return;
      }
      buffering = false;
      publish();
    });
    created.addEventListener("pause", () => {
      // Interrupted by the system: a call, unplugged headphones.
      if (!request || !created.paused || created.ended || !wantsPlay) return;
      wantsPlay = false;
      buffering = false;
      publish();
    });
    created.addEventListener("waiting", () => {
      if (!wantsPlay) return;
      buffering = true;
      publish();
    });
    created.addEventListener("timeupdate", () => {
      if (!request) return;
      // Frames stop while the page is hidden; this keeps the state moving.
      if (created.readyState >= HAVE_FUTURE_DATA) buffering = false;
      publish();
    });
    created.addEventListener("seeked", () => publish(true));
    created.addEventListener("durationchange", () => publish());
    created.addEventListener("loadedmetadata", () => {
      if (!request || pendingSeekMs === null) return;
      created.currentTime = pendingSeekMs / 1000;
      pendingSeekMs = null;
      publish(true);
    });
    created.addEventListener("ended", () => {
      if (!request) return;
      hasEnded = true;
      wantsPlay = false;
      buffering = false;
      pendingSeekMs = null;
      publish(true);
    });
    created.addEventListener("error", () => {
      if (request && created.error) handleLoadFailure();
    });
    return created;
  }

  function setSource(url: string) {
    generation += 1;
    source = url;
    element().src = url;
  }

  function handleLoadFailure() {
    if (!request || failure) return;
    const at = pendingSeekMs ?? snapshot.positionMs;
    const remoteUrl = request.track.audioUrl;
    pendingSeekMs = at > 0 ? at : null;
    if (source !== remoteUrl) {
      // The downloaded copy is unusable: stream instead.
      forget(remoteUrl);
      setSource(remoteUrl);
      if (wantsPlay) startPlayback();
      publish(true);
      return;
    }
    generation += 1;
    pendingSeekMs = at;
    failure = LOAD_ERROR;
    wantsPlay = false;
    buffering = false;
    publish(true);
  }

  /** Calls play() synchronously, so a click keeps its autoplay permission. */
  function startPlayback() {
    const target = element();
    wantsPlay = true;
    hasEnded = false;
    failure = null;
    buffering = target.readyState < HAVE_FUTURE_DATA;
    const started = generation;
    target.play().then(
      () => {
        if (started !== generation) return;
        if (!wantsPlay) {
          target.pause();
          return;
        }
        buffering = false;
        publish();
      },
      (error: unknown) => {
        if (started !== generation) return;
        const name = errorName(error);
        // AbortError: a later pause() overtook this play().
        if (name === "AbortError") return;
        if (name === "NotAllowedError") {
          wantsPlay = false;
          buffering = false;
          publish();
          return;
        }
        handleLoadFailure();
      },
    );
  }

  function load(next: LoadRequest) {
    installMediaHandlers();
    const same =
      request !== null &&
      !failure &&
      request.citySlug === next.citySlug &&
      request.editionId === next.editionId &&
      request.track.mode === next.track.mode &&
      request.track.audioUrl === next.track.audioUrl;
    if (same) {
      if (next.autoplay) play();
      return;
    }
    if (clip) endClip(false);
    const target = element();
    wantsPlay = false;
    target.pause();
    request = next;
    failure = null;
    notice = null;
    hasEnded = false;
    buffering = false;
    pendingSeekMs = null;
    setSource(cachedUrl(next.track.audioUrl));
    if (next.autoplay) startPlayback();
    publish(true);
  }

  function play() {
    notice = null;
    if (clip) endClip(false);
    if (!request) {
      publish();
      return;
    }
    if (failure) {
      // Retry from where it broke, always from the network.
      forget(request.track.audioUrl);
      setSource(request.track.audioUrl);
      startPlayback();
      publish(true);
      return;
    }
    if (hasEnded) moveTo(0);
    if (!wantsPlay || element().paused) startPlayback();
    publish();
  }

  function pause() {
    if (clip) endClip(false);
    if (!request) return;
    wantsPlay = false;
    buffering = false;
    element().pause();
    publish();
  }

  function toggle() {
    if (!clip && wantsPlay) pause();
    else play();
  }

  /** Move the clock. Leaves play/pause as it is. */
  function moveTo(ms: number) {
    const target = element();
    const position = clampPosition(ms, durationMs());
    hasEnded = false;
    pendingSeekMs = target.readyState >= HAVE_METADATA ? null : position;
    try {
      target.currentTime = position / 1000;
    } catch {
      pendingSeekMs = position;
    }
  }

  function seek(ms: number) {
    if (!request) return;
    notice = null;
    // Navigating ends a recording; the briefing resumes if it was playing.
    if (clip) endClip(true);
    moveTo(ms);
    publish(true);
  }

  /** Chapter jumps after the show has finished start it again. */
  function jump(target: number | null) {
    if (target === null) return;
    const replay = hasEnded;
    seek(target);
    if (replay) play();
  }

  function nextChapter() {
    if (!request) return;
    jump(
      nextChapterStart(request.track.segments, positionMs() + CAPTION_LEAD_MS),
    );
  }

  function previousChapter() {
    if (!request) return;
    jump(
      previousChapterStart(
        request.track.segments,
        positionMs() + CAPTION_LEAD_MS,
      ),
    );
  }

  function replaySentence() {
    if (!request) return;
    const target = replaySentenceStart(request.track, positionMs());
    if (target === null) return;
    seek(target);
    play();
  }

  function stop() {
    if (clip) endClip(false);
    notice = null;
    failure = null;
    hasEnded = false;
    wantsPlay = false;
    buffering = false;
    pendingSeekMs = null;
    request = null;
    generation += 1;
    source = "";
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    publish(true);
  }

  // ----------------------------------------------- pronunciation clips

  function clipElement(): AudioLike {
    if (clipAudio) return clipAudio;
    const created = env.createAudio();
    created.preload = "auto";
    clipAudio = created;

    const applyStart = () => {
      if (!clip) return;
      if (created.currentTime * 1000 < clip.startMs - 100) {
        created.currentTime = clip.startMs / 1000;
      }
    };
    created.addEventListener("loadedmetadata", applyStart);
    created.addEventListener("playing", () => {
      applyStart();
      publish();
    });
    created.addEventListener("timeupdate", () => {
      checkClipEnd();
      publish();
    });
    created.addEventListener("ended", () => endClip(true));
    created.addEventListener("pause", () => {
      // Interrupted by the system: stay quiet.
      if (clip && created.paused && !created.ended) endClip(false);
    });
    created.addEventListener("error", () => {
      if (clip && created.error) handleClipFailure();
    });
    return created;
  }

  function startClip(url: string) {
    if (!clip) return;
    const target = clipElement();
    clipToken += 1;
    const token = clipToken;
    if (clipSource !== url || target.error) {
      clipSource = url;
      target.src = url;
    }
    try {
      target.currentTime = clip.startMs / 1000;
    } catch {
      // Applied on loadedmetadata.
    }
    target.play().then(
      () => {
        if (token === clipToken) publish();
      },
      (error: unknown) => {
        if (token !== clipToken) return;
        const name = errorName(error);
        if (name === "AbortError") return;
        if (name === "NotAllowedError") endClip(true);
        else handleClipFailure();
      },
    );
  }

  function handleClipFailure() {
    if (!clip) return;
    if (clipSource !== clip.remoteUrl) {
      forget(clip.remoteUrl);
      startClip(clip.remoteUrl);
      return;
    }
    notice = CLIP_ERROR;
    clipSource = "";
    endClip(true);
  }

  function playClip(
    recording: PronunciationClip,
    range?: { startMs: number; endMs: number },
  ) {
    installMediaHandlers();
    notice = null;
    if (!clip) resumeAfterClip = wantsPlay;
    if (request) {
      wantsPlay = false;
      buffering = false;
      element().pause();
    }
    clipElement().pause();
    clip = {
      key: recording.key,
      remoteUrl: recording.audioUrl,
      startMs: Math.max(0, range?.startMs ?? 0),
      endMs: range?.endMs ?? null,
    };
    startClip(cachedUrl(recording.audioUrl));
    publish(true);
  }

  function checkClipEnd() {
    if (!clip || clip.endMs === null || !clipAudio) return;
    if (clipAudio.currentTime * 1000 >= clip.endMs) endClip(true);
  }

  function endClip(resume: boolean) {
    if (!clip) return;
    const shouldResume = resume && resumeAfterClip;
    clip = null;
    resumeAfterClip = false;
    clipToken += 1;
    clipAudio?.pause();
    if (shouldResume && request && !failure) startPlayback();
    publish(true);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    preload,
    load,
    play,
    pause,
    toggle,
    seek,
    nextChapter,
    previousChapter,
    goToChapter(chapter) {
      if (request) jump(chapterStart(request.track.segments, chapter));
    },
    replaySentence,
    playClip,
    stopClip: () => endClip(true),
    stop,
  };
}
