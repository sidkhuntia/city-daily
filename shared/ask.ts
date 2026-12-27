/** Contracts for the "ask about a city" feature, shared with the web client. */
import type { SourceRef } from "./types";

export const MAX_QUESTION = 300;

/** A city with a radio briefing, or a neighbourhood that has been surveyed. */
export type AskPlace =
  | { kind: "guide"; slug: string }
  | {
      kind: "walk";
      /** OpenStreetMap area key, e.g. "w945061630". */
      key: string;
    };

export const placeKey = (place: AskPlace): string =>
  place.kind === "guide" ? place.slug : `walk-${place.key}`;

export type QuestionStatus = "searching" | "writing" | "answered" | "failed";

export interface Question {
  id: string;
  text: string;
  status: QuestionStatus;
  answer: string | null;
  sources: SourceRef[];
  /** Places on the guide's map that the answer is about. */
  pinKeys: string[];
  followUps: string[];
  /** Whether the live web was searched for this answer. */
  searched: boolean;
  /** Figures and dates in the answer that none of the sources contain. */
  unchecked: string[];
  /** The answer read aloud in the host's voice, once someone asked for it. */
  speechUrl: string | null;
}

/** The shape of a browser's random session id. */
export const SESSION = /^[\w-]{16,64}$/;
