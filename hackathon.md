# Hackathon log

- **Project:** City Daily
- **Event:** Build Break
- **What it does:** Tap a city and hear a one-minute radio briefing, with a map that follows each sentence and today's local news tied to the places it recommends.
- **Live app:** not deployed
- **Repo:** https://github.com/sidkhuntia/city-daily
- **Frontend:** not deployed
- **Convex deployment:** not deployed
- **Components:** @convex-dev/rate-limiter, @convex-dev/workflow
- **Partner stack:** convex, firecrawl, mastra, assemblyai, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, internal functions, crons, scheduled functions, file storage, realtime queries, components
- **Auth:** none
- **AI models:** openai/gpt-oss-120b (Groq) or gemini-3.5-flash-lite (Google), chosen by which key is set; AssemblyAI speech to text and text to speech
- **Started:** 2026-12-21T20:50:05Z
- **Last updated:** 2026-12-27T15:40:00Z

## Partner evidence

- **Convex:** data, audio files, durable edition pipeline and live queries (`convex/schema.ts`, `convex/public.ts`, `convex/editorial/editionWorkflow.ts`, `convex/crons.ts`)
- **Firecrawl:** fetches the day's local pages for each city, cached and on a daily credit budget (`convex/sources/firecrawl.ts`, `convex/sources/gather.ts`)
- **Mastra:** news, city and guide editor agents with structured output and a fact check against sources (`convex/editorial/agents.ts`, `convex/editorial/run.ts`)
- **AssemblyAI:** host narration with word timings, and transcription of the human recordings (`convex/audio/speech.ts`, `convex/audio/transcribe.ts`)
- **Sentry:** reports failed generation jobs from the server, off until `SENTRY_DSN` is set (`convex/monitoring.ts`, `convex/lib/sentry.ts`)

Firecrawl, Mastra (on Groq) and AssemblyAI have run end to end against live keys
on a local Convex backend and published a generated Edinburgh edition. Sentry is
wired in code and has no DSN yet.

## The project

**Problem.** Arriving in a new city, you get a list of places and no idea what
today changes. A guide says which tram to catch; it does not say the tram stops
somewhere else this week.

**Product.** One tap plays a short briefing. The host names a place, the map
moves to it, the photograph changes and the words light up as they are spoken.
A recorded local voice says a place name. Then the news changes the advice.

**How it works.**

1. An hourly cron starts a morning edition where it is 6am in that city.
2. A durable workflow gathers sources (Firecrawl), edits them (Mastra),
   transcribes the recordings and narrates each line (AssemblyAI).
3. The lines are assembled into one MP3 per mode with word timings.
4. The edition is validated and published atomically. A rejected edition never
   replaces the last good one.
5. The browser reads public queries only. No visitor can trigger generation.

**Decisions.**

- One audio file and one clock drive captions, pins, photos and chapters. There
  are no chains of timers.
- Speech is cached by a hash of voice and text, so a rerun does not pay twice.
- Coordinates and routes are looked up ahead of time and stored.
- Numbers, weekdays and months in generated lines must appear in the sources.

**Sources.** Wikivoyage (CC BY-SA 4.0), event, transport, venue and statistics
pages (listed inside each briefing), OpenStreetMap data, OpenFreeMap tiles,
Open-Meteo weather, Wikimedia Commons photographs (`public/media/CREDITS.md`)
and recordings from OpenSLR 83 (CC BY-SA 4.0). The recordings are dataset
sentences used only to say a place name.

**Tests.** `pnpm test` runs 111 tests covering timeline sync, seeking and
chapters, audio assembly, grounding, validation, local dates and publication,
including a failed edition leaving the previous one in place. The screens were
checked in a browser at 390 by 844 and 1440 by 900.

**Problems met and fixed.**

- A first choice of Scottish recording was garbled; it was replaced.
- The map credit opened over the map on phones; it now folds after five seconds.
- Card text repeated the caption when a pin was tapped.
- The first generated editions failed validation because the weather sentence
  carried no source.
- Source pages were headline lists, so editors missed the tram change; the
  linked notices are now read as well.
- Guide cards tied to a date would have gone stale; dated facts now live only
  in the news stories.

**Limitations.**

- Two cities, Edinburgh and Bengaluru. Bengaluru has no living-here chapter and
  no recorded pronunciation.
- The committed Edinburgh and Bengaluru briefings are hand written from the
  sources. A generated edition replaces them and its wording is less polished.
- Bengaluru generation has not been run.
- No browser-side error reporting.
- Background playback with the screen off has not been tested on a phone.

## Log

### 2026-12-21 - working tree
Started the app from the Convex `react-vite` template: a `numbers` table, a query
and mutation used by the React page, and a sample action not yet called from the
UI (`convex/schema.ts`, `convex/myFunctions.ts`, `src/App.tsx`). No Git history
yet, so the date comes from file modification times.

### 2026-12-26 - 867a5f7
Replaced the template with City Daily. Added the typed schema and data
contracts, the audio engine driven by one clock, the MapLibre map that follows
the narration, the home and city screens, and the Convex pipeline with its
workflow, rate limiter, crons and public queries (`convex/`, `src/player/`,
`src/map/`, `src/screens/`).

### 2026-12-26 - working tree
Added sourced content for Edinburgh and Bengaluru with licensed photographs
(`content/`, `public/media/`). The briefing now plays only the place name from a
recording, names the usual tram stop before the change to it, and fixes mobile
map credit, repeated card text and a dead skip button. Added Cloudflare Workers
config (`wrangler.jsonc`).

### 2026-12-27 - working tree
Ran the pipeline with live keys. Fixed weather lines failing validation, made
Firecrawl follow the notices linked from index pages, and made a changed
transport tip be told once, as what is usual and then what is different
(`convex/sources/`, `convex/lib/`, `convex/editorial/prompts.ts`).
