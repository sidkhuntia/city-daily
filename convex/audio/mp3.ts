/** Constant 64 kbps mono MP3: small, seekable by byte offset, plays anywhere. */
import { Mp3Encoder } from "@breezystack/lamejs";
import { SAMPLE_RATE } from "./pcm";

export const MP3_KBPS = 64;
const BLOCK = 1152;

export function encodeMp3(pcm: Int16Array): Uint8Array<ArrayBuffer> {
  const encoder = new Mp3Encoder(1, SAMPLE_RATE, MP3_KBPS);
  const frames: Uint8Array[] = [];
  for (let at = 0; at < pcm.length; at += BLOCK) {
    frames.push(encoder.encodeBuffer(pcm.subarray(at, at + BLOCK)));
  }
  frames.push(encoder.flush());

  const out = new Uint8Array(frames.reduce((n, f) => n + f.length, 0));
  let offset = 0;
  for (const frame of frames) {
    out.set(frame, offset);
    offset += frame.length;
  }
  return out;
}
