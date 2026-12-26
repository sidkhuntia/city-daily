import { describe, expect, it, vi } from "vitest";
import type { PronunciationClip } from "../../shared/types";
import { createPlayer, type AudioLike, type PlayerEnv } from "./engine";
import { track } from "./fixtures";
import type { LoadRequest } from "./types";

/** Let queued media events and promise callbacks run. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function named(name: string) {
  return Object.assign(new Error(name), { name });
}

/** An <audio> element whose network and clock the test controls. */
class FakeAudio implements AudioLike {
  preload = "";
  duration = Number.NaN;
  paused = true;
  ended = false;
  readyState = 0;
  error: { code: number } | null = null;
  /** Makes the next play() reject, as autoplay rules would. */
  blocked = false;
  playCalls = 0;
  private url = "";
  private time = 0;
  private listeners = new Map<string, (() => void)[]>();
  private pending: {
    resolve: () => void;
    reject: (error: Error) => void;
  } | null = null;

  constructor(private readonly onSound: (element: FakeAudio) => void) {}

  get src() {
    return this.url;
  }
  set src(value: string) {
    this.url = value;
    this.reset();
  }
  get currentTime() {
    return this.time;
  }
  set currentTime(value: number) {
    // Like older iOS Safari: seeks before metadata are dropped.
    if (this.readyState === 0) return;
    this.time = value;
    this.ended = false;
    this.emit("seeked");
  }

  private reset() {
    this.rejectPending(named("AbortError"));
    this.time = 0;
    this.paused = true;
    this.ended = false;
    this.readyState = 0;
    this.error = null;
  }

  private emit(type: string) {
    queueMicrotask(() =>
      this.listeners.get(type)?.forEach((listener) => listener()),
    );
  }

  private rejectPending(error: Error) {
    this.pending?.reject(error);
    this.pending = null;
  }

  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  play() {
    this.playCalls += 1;
    if (this.blocked) return Promise.reject(named("NotAllowedError"));
    if (this.ended) {
      this.time = 0;
      this.ended = false;
    }
    if (this.paused) this.emit("play");
    this.paused = false;
    this.onSound(this);
    return new Promise<void>((resolve, reject) => {
      this.pending = { resolve, reject };
      if (this.readyState >= 3) this.started();
    });
  }

  private started() {
    this.emit("playing");
    this.pending?.resolve();
    this.pending = null;
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.rejectPending(named("AbortError"));
    this.emit("pause");
  }

  load() {
    this.reset();
  }

  removeAttribute() {
    this.url = "";
  }

  /** The file has downloaded enough to play. */
  async arrive() {
    this.readyState = 4;
    this.emit("loadedmetadata");
    if (!this.paused) this.started();
    await settle();
  }

  async tick(ms: number) {
    this.time = ms / 1000;
    this.emit("timeupdate");
    await settle();
  }

  async finish() {
    this.time = 20;
    this.paused = true;
    this.ended = true;
    this.emit("pause");
    this.emit("ended");
    await settle();
  }

  async fail() {
    this.error = { code: 4 };
    this.paused = true;
    this.emit("error");
    this.rejectPending(named("NotSupportedError"));
    await settle();
  }
}

function setup(options: { fetchFails?: boolean } = {}) {
  const elements: FakeAudio[] = [];
  const overlaps: string[] = [];
  const frames = new Map<number, () => void>();
  let nextFrame = 1;
  const handlers = new Map<string, MediaSessionActionHandler>();
  const session = {
    metadata: null as MediaMetadata | null,
    playbackState: "none" as MediaSessionPlaybackState,
    setActionHandler: (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      if (handler) handlers.set(action, handler);
    },
    setPositionState: vi.fn(),
  };
  const revoked: string[] = [];

  const env: PlayerEnv = {
    createAudio: () => {
      const element = new FakeAudio((sounding) => {
        for (const other of elements) {
          if (other !== sounding && !other.paused) overlaps.push(sounding.src);
        }
      });
      elements.push(element);
      return element;
    },
    fetch: async (url) => {
      if (options.fetchFails) throw new Error("offline");
      return {
        ok: true,
        blob: async () => new Blob([url], { type: "audio/mpeg" }),
      };
    },
    createObjectURL: () => `blob:${Math.random()}`,
    revokeObjectURL: (url) => revoked.push(url),
    requestFrame: (callback) => {
      frames.set(nextFrame, callback);
      return nextFrame++;
    },
    cancelFrame: (handle) => frames.delete(handle),
    mediaSession: session as unknown as MediaSession,
    createMetadata: (init) => init as MediaMetadata,
  };

  const player = createPlayer(env);
  return {
    player,
    elements,
    overlaps,
    frames,
    handlers,
    session,
    revoked,
    get main() {
      return elements[0];
    },
    get clipElement() {
      return elements[1];
    },
    async runFrame() {
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback());
      await settle();
    },
    state: () => player.getSnapshot(),
  };
}

const request = (overrides: Partial<LoadRequest> = {}): LoadRequest => ({
  citySlug: "edinburgh",
  editionId: "e1",
  track: track(),
  autoplay: true,
  ...overrides,
});

const clip: PronunciationClip = {
  key: "waverley",
  place: "Waverley",
  accent: "Scottish",
  audioUrl: "/clips/waverley.mp3",
  durationMs: 3000,
  transcript: "Waverley station.",
  words: [],
  nameStartMs: 500,
  nameEndMs: 1200,
  license: "CC BY-SA 4.0",
  licenseUrl: "https://example.org",
  sourceUrl: "https://example.org",
  attribution: "Test",
};

async function playing(options: Parameters<typeof setup>[0] = {}) {
  const world = setup(options);
  world.player.load(request());
  await world.main.arrive();
  return world;
}

describe("loading and playback", () => {
  it("starts idle", () => {
    expect(setup().state().status).toBe("idle");
  });

  it("calls play() synchronously inside load", async () => {
    const world = setup();
    world.player.load(request());
    expect(world.main.playCalls).toBe(1);
    expect(world.state().status).toBe("loading");
    await world.main.arrive();
    expect(world.state().status).toBe("playing");
  });

  it("stays paused without autoplay", async () => {
    const world = setup();
    world.player.load(request({ autoplay: false }));
    await world.main.arrive();
    expect(world.main.playCalls).toBe(0);
    expect(world.state().status).toBe("paused");
  });

  it("goes to paused when autoplay is refused", async () => {
    const world = setup();
    world.player.load(request({ autoplay: false }));
    world.main.blocked = true;
    world.player.play();
    await settle();
    expect(world.state()).toMatchObject({ status: "paused", error: null });
    world.main.blocked = false;
    world.player.toggle();
    await world.main.arrive();
    expect(world.state().status).toBe("playing");
  });

  it("derives segment and word from the element clock", async () => {
    const world = await playing();
    await world.main.tick(9600);
    expect(world.state()).toMatchObject({
      positionMs: 9600,
      segmentIndex: 2,
      wordIndex: 1,
    });
  });

  it("follows the clock between media events using frames", async () => {
    const world = await playing();
    world.main.currentTime = 6.5;
    await world.runFrame();
    expect(world.state().segmentIndex).toBe(1);
    expect(world.frames.size).toBe(1);
    world.player.pause();
    await settle();
    expect(world.frames.size).toBe(0);
  });

  it("keeps the same snapshot until something visible changes", async () => {
    const world = await playing();
    await world.main.tick(1100);
    const before = world.state();
    const listener = vi.fn();
    world.player.subscribe(listener);
    await world.main.tick(1150);
    expect(world.state()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    await world.main.tick(1250);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("shows loading while buffering and recovers", async () => {
    const world = await playing();
    world.main.readyState = 2;
    world.main["emit"]("waiting");
    await settle();
    expect(world.state().status).toBe("loading");
    world.main.readyState = 4;
    await world.main.tick(500);
    expect(world.state().status).toBe("playing");
  });

  it("notices a system interruption", async () => {
    const world = await playing();
    world.main.pause();
    await settle();
    expect(world.state().status).toBe("paused");
  });

  it("applies a seek made before the audio has loaded", async () => {
    const world = setup();
    world.player.load(request());
    world.player.seek(9000);
    expect(world.state()).toMatchObject({ positionMs: 9000, segmentIndex: 2 });
    await world.main.arrive();
    expect(world.main.currentTime).toBe(9);
    expect(world.state().positionMs).toBe(9000);
  });

  it("clamps seeks to the track", async () => {
    const world = await playing();
    world.player.seek(-100);
    expect(world.state().positionMs).toBe(0);
    world.player.seek(99999);
    expect(world.state().positionMs).toBe(20000);
  });

  it("ends, then replays from the top", async () => {
    const world = await playing();
    await world.main.finish();
    expect(world.state()).toMatchObject({
      status: "ended",
      positionMs: 20000,
    });
    world.player.toggle();
    await settle();
    expect(world.state()).toMatchObject({ status: "playing", positionMs: 0 });
  });

  it("stops to idle", async () => {
    const world = await playing();
    world.player.stop();
    await settle();
    expect(world.state()).toMatchObject({ status: "idle", track: null });
    expect(world.main.paused).toBe(true);
    expect(world.session.playbackState).toBe("none");
  });
});

describe("chapters and sentences", () => {
  it("moves between chapters", async () => {
    const world = await playing();
    world.player.nextChapter();
    expect(world.state().positionMs).toBe(9000);
    world.player.nextChapter();
    expect(world.state().positionMs).toBe(15000);
    world.player.nextChapter();
    expect(world.state().positionMs).toBe(15000);
    world.player.previousChapter();
    expect(world.state().positionMs).toBe(9000);
    world.player.goToChapter("today");
    expect(world.state().positionMs).toBe(0);
  });

  it("restarts the chapter when well into it", async () => {
    const world = await playing();
    await world.main.tick(13000);
    world.player.previousChapter();
    expect(world.state().positionMs).toBe(9000);
  });

  it("stays paused across a chapter change", async () => {
    const world = await playing();
    world.player.pause();
    world.player.nextChapter();
    await settle();
    expect(world.state()).toMatchObject({
      status: "paused",
      positionMs: 9000,
    });
  });

  it("starts again when a chapter is chosen after the end", async () => {
    const world = await playing();
    await world.main.finish();
    world.player.goToChapter("eat");
    await settle();
    expect(world.state()).toMatchObject({
      status: "playing",
      positionMs: 15000,
    });
  });

  it("replays the current sentence, even when paused", async () => {
    const world = await playing();
    await world.main.tick(4000);
    world.player.pause();
    world.player.replaySentence();
    await settle();
    expect(world.state()).toMatchObject({
      status: "playing",
      positionMs: 2440,
      segmentIndex: 0,
      wordIndex: 5,
    });
  });
});

describe("switching city or mode", () => {
  it("stops the previous briefing cleanly", async () => {
    const world = await playing();
    await world.main.tick(9000);
    const london = track({ audioUrl: "/audio/london.mp3" });
    world.player.load(request({ citySlug: "london", track: london }));
    expect(world.state()).toMatchObject({
      citySlug: "london",
      positionMs: 0,
      segmentIndex: 0,
    });
    await world.main.arrive();
    expect(world.elements).toHaveLength(1);
    expect(world.main.src).toBe("/audio/london.mp3");
    expect(world.state().status).toBe("playing");
    expect(world.overlaps).toEqual([]);
  });

  it("ignores the superseded load when switching before it starts", async () => {
    const world = setup();
    world.player.load(request());
    world.player.load(request({ track: track({ mode: "today" }) }));
    await world.main.arrive();
    expect(world.state()).toMatchObject({ mode: "today", status: "playing" });
  });

  it("does not restart the edition already playing", async () => {
    const world = await playing();
    await world.main.tick(5000);
    world.player.load(request({ track: track() }));
    expect(world.state().positionMs).toBe(5000);
    expect(world.main.playCalls).toBe(1);
  });
});

describe("preloading and errors", () => {
  it("plays the downloaded copy when ready", async () => {
    const world = setup();
    world.player.preload("/audio/edinburgh.mp3");
    await settle();
    world.player.load(request());
    expect(world.main.src).toMatch(/^blob:/);
  });

  it("streams when the preload failed", async () => {
    const world = setup({ fetchFails: true });
    world.player.preload("/audio/edinburgh.mp3");
    await settle();
    world.player.load(request());
    expect(world.main.src).toBe("/audio/edinburgh.mp3");
    await world.main.arrive();
    expect(world.state().status).toBe("playing");
  });

  it("falls back to streaming when the downloaded copy breaks", async () => {
    const world = setup();
    world.player.preload("/audio/edinburgh.mp3");
    await settle();
    world.player.load(request());
    await world.main.fail();
    expect(world.main.src).toBe("/audio/edinburgh.mp3");
    expect(world.revoked).toHaveLength(1);
    await world.main.arrive();
    expect(world.state().status).toBe("playing");
  });

  it("reports a failure and retries from the same place", async () => {
    const world = await playing();
    await world.main.tick(9500);
    await world.main.fail();
    expect(world.state()).toMatchObject({
      status: "error",
      positionMs: 9500,
    });
    expect(world.state().error).toMatch(/couldn't load/);
    world.player.toggle();
    await world.main.arrive();
    expect(world.state()).toMatchObject({
      status: "playing",
      positionMs: 9500,
      error: null,
    });
    expect(world.main.currentTime).toBe(9.5);
  });
});

describe("pronunciation recordings", () => {
  it("pauses, plays the range, then resumes where it left off", async () => {
    const world = await playing();
    await world.main.tick(7000);
    world.player.playClip(clip, { startMs: 500, endMs: 1200 });
    expect(world.main.paused).toBe(true);
    await world.clipElement.arrive();
    expect(world.clipElement.currentTime).toBe(0.5);
    expect(world.state()).toMatchObject({
      status: "paused",
      clipKey: "waverley",
      positionMs: 7000,
    });
    world.clipElement.currentTime = 1.1;
    await world.runFrame();
    expect(world.state().clipKey).toBe("waverley");
    world.clipElement.currentTime = 1.21;
    await world.runFrame();
    expect(world.clipElement.paused).toBe(true);
    expect(world.state()).toMatchObject({
      status: "playing",
      clipKey: null,
      positionMs: 7000,
    });
    expect(world.overlaps).toEqual([]);
  });

  it("ends the range from media events when frames are stopped", async () => {
    const world = await playing();
    world.player.playClip(clip, { startMs: 500, endMs: 1200 });
    await world.clipElement.arrive();
    await world.clipElement.tick(1300);
    expect(world.state().clipKey).toBeNull();
  });

  it("stays paused afterwards if it was paused", async () => {
    const world = await playing();
    world.player.pause();
    world.player.playClip(clip);
    await world.clipElement.arrive();
    await world.clipElement.finish();
    expect(world.state()).toMatchObject({ status: "paused", clipKey: null });
    expect(world.main.paused).toBe(true);
  });

  it("remembers to resume when one recording replaces another", async () => {
    const world = await playing();
    world.player.playClip(clip);
    await world.clipElement.arrive();
    world.player.playClip({ ...clip, key: "meadows", audioUrl: "/m.mp3" });
    await world.clipElement.arrive();
    expect(world.state().clipKey).toBe("meadows");
    world.player.stopClip();
    await settle();
    expect(world.state().status).toBe("playing");
    expect(world.overlaps).toEqual([]);
  });

  it("does not resume after pause or a lock-screen pause", async () => {
    const world = await playing();
    world.player.playClip(clip);
    await world.clipElement.arrive();
    world.handlers.get("pause")!({ action: "pause" });
    await settle();
    expect(world.state()).toMatchObject({ status: "paused", clipKey: null });
    expect(world.clipElement.paused).toBe(true);
    expect(world.main.paused).toBe(true);
  });

  it("is cut off by play, seek and switching city", async () => {
    const world = await playing();
    for (const interrupt of [
      () => world.player.play(),
      () => world.player.seek(1000),
      () =>
        world.player.load(
          request({ track: track({ audioUrl: "/audio/london.mp3" }) }),
        ),
    ]) {
      world.player.playClip(clip);
      await world.clipElement.arrive();
      interrupt();
      await settle();
      expect(world.state().clipKey).toBeNull();
      expect(world.clipElement.paused).toBe(true);
      expect(world.main.paused).toBe(false);
      await world.main.arrive();
    }
    expect(world.overlaps).toEqual([]);
  });

  it("silences the recording if the briefing starts from outside", async () => {
    const world = await playing();
    world.player.playClip(clip);
    await world.clipElement.arrive();
    await settle();
    // A hardware key resumes the briefing element directly.
    world.main.paused = false;
    world.main["emit"]("play");
    await settle();
    expect(world.clipElement.paused).toBe(true);
    expect(world.state().clipKey).toBeNull();
  });

  it("reports a broken recording without breaking the briefing", async () => {
    const world = await playing();
    world.player.playClip(clip);
    await world.clipElement.fail();
    await settle();
    expect(world.state()).toMatchObject({ status: "playing", clipKey: null });
    expect(world.state().error).toMatch(/recording/);
  });

  it("plays with no briefing loaded", async () => {
    const world = setup();
    world.player.playClip(clip);
    await world.elements[0].arrive();
    expect(world.state()).toMatchObject({
      status: "idle",
      clipKey: "waverley",
    });
    await world.elements[0].finish();
    expect(world.state().clipKey).toBeNull();
  });
});

describe("lock screen", () => {
  it("describes the show and drives it", async () => {
    const world = await playing();
    expect(world.session.metadata).toMatchObject({
      title: "Discover Edinburgh",
      artist: "City Daily",
      album: "Today",
    });
    expect(world.session.playbackState).toBe("playing");
    world.handlers.get("seekto")!({ action: "seekto", seekTime: 9.5 });
    await settle();
    expect(world.state().positionMs).toBe(9500);
    expect(world.session.metadata).toMatchObject({ album: "Getting around" });
    world.handlers.get("nexttrack")!({ action: "nexttrack" });
    expect(world.state().positionMs).toBe(15000);
    world.handlers.get("pause")!({ action: "pause" });
    await settle();
    expect(world.session.playbackState).toBe("paused");
  });
});
