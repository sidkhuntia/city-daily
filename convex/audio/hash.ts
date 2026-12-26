import { sha256Hex } from "../lib/text";

export const speechHash = (voiceId: string, text: string) =>
  sha256Hex(`${voiceId}\n${text}`);
