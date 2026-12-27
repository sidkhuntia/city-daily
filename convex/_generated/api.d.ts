/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as answer_brief from "../answer/brief.js";
import type * as answer_desk from "../answer/desk.js";
import type * as answer_speak from "../answer/speak.js";
import type * as ask from "../ask.js";
import type * as audio_assemble from "../audio/assemble.js";
import type * as audio_clips from "../audio/clips.js";
import type * as audio_excerpt from "../audio/excerpt.js";
import type * as audio_hash from "../audio/hash.js";
import type * as audio_loudness from "../audio/loudness.js";
import type * as audio_mp3 from "../audio/mp3.js";
import type * as audio_nameSpan from "../audio/nameSpan.js";
import type * as audio_pcm from "../audio/pcm.js";
import type * as audio_speech from "../audio/speech.js";
import type * as audio_speechCache from "../audio/speechCache.js";
import type * as audio_timeline from "../audio/timeline.js";
import type * as audio_transcribe from "../audio/transcribe.js";
import type * as catalog from "../catalog.js";
import type * as crons from "../crons.js";
import type * as editions from "../editions.js";
import type * as editorial_agents from "../editorial/agents.js";
import type * as editorial_editionWorkflow from "../editorial/editionWorkflow.js";
import type * as editorial_guideDesk from "../editorial/guideDesk.js";
import type * as editorial_model from "../editorial/model.js";
import type * as editorial_newsDesk from "../editorial/newsDesk.js";
import type * as editorial_prompts from "../editorial/prompts.js";
import type * as editorial_run from "../editorial/run.js";
import type * as editorial_schemas from "../editorial/schemas.js";
import type * as guides from "../guides.js";
import type * as jobs from "../jobs.js";
import type * as lib_compose from "../lib/compose.js";
import type * as lib_grounding from "../lib/grounding.js";
import type * as lib_script from "../lib/script.js";
import type * as lib_sentry from "../lib/sentry.js";
import type * as lib_text from "../lib/text.js";
import type * as lib_time from "../lib/time.js";
import type * as lib_urls from "../lib/urls.js";
import type * as lib_validate from "../lib/validate.js";
import type * as lib_weather from "../lib/weather.js";
import type * as limits from "../limits.js";
import type * as maintenance from "../maintenance.js";
import type * as monitoring from "../monitoring.js";
import type * as pipeline from "../pipeline.js";
import type * as public_ from "../public.js";
import type * as seed from "../seed.js";
import type * as sources_documents from "../sources/documents.js";
import type * as sources_firecrawl from "../sources/firecrawl.js";
import type * as sources_gather from "../sources/gather.js";
import type * as sources_pages from "../sources/pages.js";
import type * as voice from "../voice.js";
import type * as weather from "../weather.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "answer/brief": typeof answer_brief;
  "answer/desk": typeof answer_desk;
  "answer/speak": typeof answer_speak;
  ask: typeof ask;
  "audio/assemble": typeof audio_assemble;
  "audio/clips": typeof audio_clips;
  "audio/excerpt": typeof audio_excerpt;
  "audio/hash": typeof audio_hash;
  "audio/loudness": typeof audio_loudness;
  "audio/mp3": typeof audio_mp3;
  "audio/nameSpan": typeof audio_nameSpan;
  "audio/pcm": typeof audio_pcm;
  "audio/speech": typeof audio_speech;
  "audio/speechCache": typeof audio_speechCache;
  "audio/timeline": typeof audio_timeline;
  "audio/transcribe": typeof audio_transcribe;
  catalog: typeof catalog;
  crons: typeof crons;
  editions: typeof editions;
  "editorial/agents": typeof editorial_agents;
  "editorial/editionWorkflow": typeof editorial_editionWorkflow;
  "editorial/guideDesk": typeof editorial_guideDesk;
  "editorial/model": typeof editorial_model;
  "editorial/newsDesk": typeof editorial_newsDesk;
  "editorial/prompts": typeof editorial_prompts;
  "editorial/run": typeof editorial_run;
  "editorial/schemas": typeof editorial_schemas;
  guides: typeof guides;
  jobs: typeof jobs;
  "lib/compose": typeof lib_compose;
  "lib/grounding": typeof lib_grounding;
  "lib/script": typeof lib_script;
  "lib/sentry": typeof lib_sentry;
  "lib/text": typeof lib_text;
  "lib/time": typeof lib_time;
  "lib/urls": typeof lib_urls;
  "lib/validate": typeof lib_validate;
  "lib/weather": typeof lib_weather;
  limits: typeof limits;
  maintenance: typeof maintenance;
  monitoring: typeof monitoring;
  pipeline: typeof pipeline;
  public: typeof public_;
  seed: typeof seed;
  "sources/documents": typeof sources_documents;
  "sources/firecrawl": typeof sources_firecrawl;
  "sources/gather": typeof sources_gather;
  "sources/pages": typeof sources_pages;
  voice: typeof voice;
  weather: typeof weather;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  workflow: import("@convex-dev/workflow/_generated/component.js").ComponentApi<"workflow">;
};
