/**
 * One spoken question: the microphone streams to AssemblyAI, words appear as
 * they are heard, and the first finished sentence ends the session.
 */
const URL_BASE = "wss://streaming.assemblyai.com/v3/ws";
const MAX_MS = 30_000;

interface Options {
  getToken: () => Promise<string>;
  /** Names the model should expect, such as the city and its places. */
  keyterms: string[];
  onText: (text: string) => void;
  /** Called once: with the sentence heard, or "" if nothing was. */
  onDone: (text: string) => void;
}

export async function listen({
  getToken,
  keyterms,
  onText,
  onDone,
}: Options): Promise<() => void> {
  // Created at once, while the tap still allows audio to start.
  const context = new AudioContext();
  let stream: MediaStream | null = null;
  let socket: WebSocket | null = null;
  let heard = "";
  let done = false;
  let timer = 0;

  const release = () => {
    window.clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") void context.close();
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "Terminate" }));
      socket.close();
    }
  };
  const finish = () => {
    if (done) return;
    done = true;
    release();
    onDone(heard);
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    const [token] = await Promise.all([
      getToken(),
      context.audioWorklet.addModule("/pcm-worklet.js"),
    ]);
    await context.resume();

    const params = new URLSearchParams({
      token,
      speech_model: "u3-rt-pro",
      encoding: "pcm_s16le",
      sample_rate: String(context.sampleRate),
      min_turn_silence: "800",
      keyterms_prompt: JSON.stringify(keyterms.slice(0, 50)),
    });
    socket = new WebSocket(`${URL_BASE}?${params}`);
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as {
        type: string;
        transcript?: string;
        end_of_turn?: boolean;
      };
      if (message.type !== "Turn" || !message.transcript) return;
      heard = message.transcript;
      onText(heard);
      if (message.end_of_turn) finish();
    };
    socket.onerror = finish;
    socket.onclose = finish;

    const source = context.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(context, "pcm");
    worklet.port.onmessage = (event) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(event.data as ArrayBuffer);
      }
    };
    source.connect(worklet).connect(context.destination);
    timer = window.setTimeout(finish, MAX_MS);
    return finish;
  } catch (error) {
    done = true;
    release();
    throw error;
  }
}
