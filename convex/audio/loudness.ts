/**
 * Brings studio narration and field recordings to the same perceived level:
 * RMS measured only over windows that contain speech, then a brickwall limiter.
 */
import { SAMPLE_RATE } from "./pcm";

const FULL_SCALE = 32768;
const WINDOW = SAMPLE_RATE / 50; // 20 ms
const LOOKAHEAD = SAMPLE_RATE / 200; // 5 ms
const RELEASE_PER_SAMPLE = 1 / (SAMPLE_RATE * 0.08);

export const TARGET_DB = -18;
export const CEILING_DB = -1;
const SILENCE_DB = -50;
const RELATIVE_GATE_DB = -25;
const MAX_GAIN_DB = 30;

const fromDb = (db: number) => 10 ** (db / 20);

/** RMS (0..1) over speech windows only; 0 when there is nothing but silence. */
export function speechRms(samples: Int16Array): number {
  const powers: number[] = [];
  for (let start = 0; start < samples.length; start += WINDOW) {
    const end = Math.min(start + WINDOW, samples.length);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const x = samples[i] / FULL_SCALE;
      sum += x * x;
    }
    powers.push(sum / (end - start));
  }
  const audible = powers.filter((p) => p > fromDb(SILENCE_DB) ** 2);
  if (audible.length === 0) return 0;
  const loudest = audible.reduce((a, b) => Math.max(a, b), 0);
  const gate = loudest * fromDb(RELATIVE_GATE_DB) ** 2;
  const speech = audible.filter((p) => p >= gate);
  return Math.sqrt(speech.reduce((a, b) => a + b, 0) / speech.length);
}

/** Gain per sample that keeps `samples * gain` under the ceiling, smoothly. */
function limiterEnvelope(samples: Int16Array, gain: number): Float32Array {
  const ceiling = fromDb(CEILING_DB) * FULL_SCALE;
  const n = samples.length;
  const required = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const level = Math.abs(samples[i]) * gain;
    required[i] = level > ceiling ? ceiling / level : 1;
  }

  // Minimum over the next LOOKAHEAD samples (monotonic queue, right to left).
  const ahead = new Float32Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (tail > head && required[queue[tail - 1]] >= required[i]) tail--;
    queue[tail++] = i;
    while (queue[head] > i + LOOKAHEAD) head++;
    ahead[i] = required[queue[head]];
  }

  // Averaging those minima ramps the gain down before each peak arrives and
  // still never exceeds what the peak requires; then release slowly.
  const envelope = new Float32Array(n);
  let sum = 0;
  let previous = 1;
  for (let i = 0; i < n; i++) {
    sum += ahead[i];
    if (i >= LOOKAHEAD) sum -= ahead[i - LOOKAHEAD];
    const average = sum / Math.min(i + 1, LOOKAHEAD);
    previous = Math.min(average, required[i], previous + RELEASE_PER_SAMPLE);
    envelope[i] = previous;
  }
  return envelope;
}

export function normalizeLoudness(samples: Int16Array): Int16Array {
  const rms = speechRms(samples);
  if (rms === 0) return samples.slice();
  const gain = Math.min(fromDb(TARGET_DB) / rms, fromDb(MAX_GAIN_DB));
  const envelope = limiterEnvelope(samples, gain);
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.round(samples[i] * gain * envelope[i]);
    out[i] = Math.max(-FULL_SCALE, Math.min(FULL_SCALE - 1, value));
  }
  return out;
}
