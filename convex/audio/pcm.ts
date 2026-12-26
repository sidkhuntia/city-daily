/** 16-bit little-endian mono PCM, the one format used between pipeline steps. */

export const SAMPLE_RATE = 24_000;

export const msToSamples = (ms: number) =>
  Math.round((ms * SAMPLE_RATE) / 1000);

export const samplesToMs = (samples: number) =>
  Math.round((samples * 1000) / SAMPLE_RATE);

export function pcmFromBytes(bytes: Uint8Array): Int16Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Int16Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true);
  }
  return samples;
}

export function bytesFromPcm(samples: Int16Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(i * 2, samples[i], true);
  }
  return bytes;
}

/** Reads a WAV file, insisting on the format the recordings are prepared in. */
export function parseWav(bytes: Uint8Array): Int16Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) =>
    String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") {
    throw new Error("Not a WAV file");
  }

  let format: { channels: number; rate: number; bits: number } | null = null;
  for (let at = 12; at + 8 <= bytes.byteLength;) {
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt ") {
      const encoding = view.getUint16(body, true);
      if (encoding !== 1 && encoding !== 0xfffe) {
        throw new Error("WAV is not integer PCM");
      }
      format = {
        channels: view.getUint16(body + 2, true),
        rate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (
        !format ||
        format.channels !== 1 ||
        format.rate !== SAMPLE_RATE ||
        format.bits !== 16
      ) {
        throw new Error(
          `WAV must be ${SAMPLE_RATE} Hz mono 16-bit, got ${JSON.stringify(format)}`,
        );
      }
      return pcmFromBytes(bytes.subarray(body, body + size));
    }
    at = body + size + (size % 2);
  }
  throw new Error("WAV has no data chunk");
}
