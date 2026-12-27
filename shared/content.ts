/**
 * Shape of the hand-verified city files in `content/<slug>.json`. These seed
 * Convex: permanent guide knowledge plus one curated first edition.
 */
import type {
  Camera,
  Card,
  Chapter,
  City,
  MediaAsset,
  Pin,
  PronunciationClip,
  Route,
  Story,
} from "./types";

export interface ContentClip extends Omit<
  PronunciationClip,
  | "audioUrl"
  | "words"
  | "durationMs"
  | "nameStartMs"
  | "nameEndMs"
  | "transcript"
> {
  /** Repo-relative path to a 24 kHz mono 16-bit PCM WAV. */
  file: string;
  /** Transcript as published by the dataset index. */
  datasetTranscript: string;
}

export interface ScriptLine {
  chapter: Chapter;
  speaker: "host" | "local";
  /** Spoken text. For `local` lines, the dataset transcript. */
  text: string;
  /** Use the card's narration and links. */
  cardKey?: string;
  pinKey?: string;
  mediaKey?: string;
  routeKey?: string;
  storyKey?: string;
  clipKey?: string;
  /** The line reads the forecast. */
  weather?: boolean;
  camera?: Camera;
}

export interface CityContent {
  city: City;
  /** Host voice id for text-to-speech. */
  voiceId: string;
  /** Places the news search should look for. */
  newsQueries: string[];
  /** Official or trusted pages to read on every edition. */
  trustedSources: { url: string; publisher: string }[];
  /** Wikivoyage pages the guide was built from. */
  guidePages: string[];
  holdUntil?: string;
  media: MediaAsset[];
  pins: Pin[];
  cards: Card[];
  routes: Route[];
  clips: ContentClip[];
  stories: (Story & { sourceExcerpt: string })[];
  editions: {
    /** YYYY-MM-DD the curated scripts were verified for. */
    localDate: string;
    teaser: string;
    discover: ScriptLine[];
    today: ScriptLine[];
  };
}
