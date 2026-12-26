/**
 * The AssemblyAI and Firecrawl actions, run through the real SDKs against a
 * local server that speaks their documented protocols. No keys, no network.
 */
import { createServer, type IncomingMessage } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { internal } from "./_generated/api";
import { SAMPLE_RATE, bytesFromPcm } from "./audio/pcm";
import { SLUG, VOICE, DATE, script, seedCity } from "./test.fixtures";
import { setup, type Harness } from "./test.setup";

const fake = vi.hoisted(() => ({ url: "" }));

vi.mock("assemblyai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("assemblyai")>();
  class AssemblyAI extends actual.AssemblyAI {
    constructor(params: ConstructorParameters<typeof actual.AssemblyAI>[0]) {
      super({ ...params, baseUrl: fake.url, ttsBaseUrl: fake.url });
    }
  }
  return { ...actual, AssemblyAI };
});

vi.mock("firecrawl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("firecrawl")>();
  class Firecrawl extends actual.default {
    constructor(options: { apiKey: string }) {
      super({ ...options, apiUrl: fake.url });
    }
  }
  return { ...actual, default: Firecrawl };
});

interface Socket {
  send(data: string): void;
  close(code: number): void;
  on(event: "message", listener: (data: Buffer) => void): void;
}

const requests: { path: string; body: Record<string, unknown> | null }[] = [];
const sessions: string[] = [];

/** One second of audio per request, words timed on the session timeline. */
function speak(socket: Socket) {
  let text = "";
  let flushId = 0;
  const send = (frame: object) => socket.send(JSON.stringify(frame));
  send({
    type: "Begin",
    id: "session",
    expires_at: 2_000_000_000,
    configuration: { word_boundaries: true, sample_rate: SAMPLE_RATE },
  });
  socket.on("message", (data) => {
    const frame = JSON.parse(data.toString()) as {
      type: string;
      text?: string;
    };
    if (frame.type === "Generate") text += frame.text;
    if (frame.type === "Flush") {
      const audioStart = flushId * 1000;
      const audio = Buffer.from(
        bytesFromPcm(new Int16Array(SAMPLE_RATE).fill(100)),
      ).toString("base64");
      send({ type: "Audio", audio, flush_id: flushId });
      send({ type: "FlushDone", flush_id: flushId, audio_duration_ms: 1000 });
      send({
        type: "WordBoundaries",
        flush_id: flushId,
        audio_start_ms: audioStart,
        words: text.split(/\s+/).map((word, i) => ({
          word,
          start: audioStart + i * 10,
          end: audioStart + i * 10 + 5,
          confidence: 1,
        })),
      });
      text = "";
      flushId++;
    }
    if (frame.type === "Terminate") {
      send({ type: "Termination", audio_duration_seconds: flushId });
      socket.close(1000);
    }
  });
}

const replies: Record<string, unknown> = {
  "/v2/upload": { upload_url: "https://cdn.example/audio" },
  "/v2/transcript": { id: "tr_1", status: "queued" },
  "/v2/transcript/tr_1": {
    id: "tr_1",
    status: "completed",
    text: "Central Station.",
    words: [
      { text: "Central", start: 100, end: 400, confidence: 1 },
      { text: "Station.", start: 450, end: 800, confidence: 1 },
    ],
  },
  "/v2/scrape": {
    success: true,
    data: {
      markdown: "# News\n[Trams](https://a.example) change on Monday.",
      metadata: { title: "Council news" },
    },
  },
  "/v2/search": {
    success: true,
    data: {
      news: [
        {
          url: "https://news.example/story",
          title: "Festival road closures",
          snippet: "Roads close for the festival.",
          date: "2 days ago",
        },
      ],
    },
  },
};

async function body(request: IncomingMessage) {
  let raw = "";
  for await (const chunk of request) raw += chunk;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const server = createServer((request, response) => {
  void body(request).then((json) => {
    const path = new URL(request.url!, fake.url).pathname;
    requests.push({ path, body: json });
    response.setHeader("Content-Type", "application/json");
    response.statusCode = path in replies ? 200 : 404;
    response.end(JSON.stringify(replies[path] ?? { error: "unknown" }));
  });
});

beforeAll(async () => {
  const fromAssemblyAi = createRequire(
    createRequire(import.meta.url).resolve("assemblyai"),
  );
  const { WebSocketServer } = fromAssemblyAi("ws") as {
    WebSocketServer: new (options: object) => {
      on(
        event: "connection",
        listener: (socket: Socket, request: IncomingMessage) => void,
      ): void;
    };
  };
  new WebSocketServer({ server }).on("connection", (socket, request) => {
    sessions.push(request.url!);
    speak(socket);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubEnv("ASSEMBLYAI_API_KEY", "test");
  vi.stubEnv("FIRECRAWL_API_KEY", "test");
});

afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

const clip = (t: Harness) =>
  t.run(async (ctx) => (await ctx.db.query("clips").first())!);

describe("AssemblyAI", () => {
  test("synthesises uncached lines over one session, then none", async () => {
    const t = setup();
    await seedCity(t);
    const args = { citySlug: SLUG, localDate: DATE, script };

    const first = await t.action(internal.audio.speech.synthesizeScript, args);
    expect(first.cached).toBe(0);
    expect(first.synthesized).toBeGreaterThan(5);
    expect(sessions).toHaveLength(1);
    const query = new URL(sessions[0], fake.url).searchParams;
    expect(Object.fromEntries(query)).toMatchObject({
      voice_id: VOICE,
      sample_rate: "24000",
      encoding: "pcm_s16le",
      word_boundaries: "true",
    });

    const rows = await t.run(
      async (ctx) => await ctx.db.query("speech").take(50),
    );
    expect(rows).toHaveLength(first.synthesized);
    for (const row of rows) {
      // Session timeline offsets are removed: each line starts near zero.
      expect(row.words[0].startMs).toBe(0);
      expect(row.words.map((w) => w.text).join(" ")).toBe(row.text);
      expect(row.durationMs).toBe(1000);
    }

    const second = await t.action(internal.audio.speech.synthesizeScript, args);
    expect(second).toEqual({ synthesized: 0, cached: first.synthesized });
    expect(sessions).toHaveLength(1);
  });

  test("transcribes a recording once and finds the name", async () => {
    const t = setup();
    await seedCity(t);
    const { _id } = await clip(t);
    await t.run(async (ctx) => {
      await ctx.db.patch("clips", _id, { transcriptId: undefined, words: [] });
    });

    const run = () =>
      t.action(internal.audio.transcribe.transcribeClips, { citySlug: SLUG });
    expect(await run()).toBe(1);
    expect(await clip(t)).toMatchObject({
      transcriptId: "tr_1",
      transcript: "Central Station.",
      nameStartMs: 40,
      nameEndMs: 940,
    });
    expect(
      requests.find((r) => r.path === "/v2/transcript")!.body,
    ).toMatchObject({
      speech_models: ["assemblyai-stt-3-7", "universal-2"],
      keyterms_prompt: ["Central Station"],
    });
    expect(await run()).toBe(0);
  });
});

describe("Firecrawl", () => {
  test("reads pages and news once, then serves the cache", async () => {
    const t = setup();
    await seedCity(t);
    const gather = () =>
      t.action(internal.sources.gather.gather, { citySlug: SLUG });

    const documents = await gather();
    expect(documents).toEqual([
      expect.objectContaining({
        url: "https://example.org/news",
        publisher: "Example",
        title: "Council news",
        text: "# News\nTrams change on Monday.",
      }),
      expect.objectContaining({
        url: "https://news.example/story",
        publisher: "news.example",
        text: "Roads close for the festival.",
        publishedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    ]);
    expect(requests.find((r) => r.path === "/v2/search")!.body).toMatchObject({
      sources: [expect.anything()],
      limit: 10,
      tbs: "qdr:w",
    });

    const spent = requests.length;
    expect(await gather()).toEqual(documents);
    expect(requests).toHaveLength(spent);
  });
});
