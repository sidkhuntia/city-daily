# Hackathon log

- **Project:** City Daily
- **Event:** Build Break
- **What it does:** Ask about any city and get a sourced answer from pages searched just now, or hear a one-minute radio briefing with a map that follows each sentence.
- **Live app:** https://citydaily.sidkhuntia.in
- **Repo:** https://github.com/sidkhuntia/city-daily
- **Frontend:** Other (Cloudflare Workers static assets)
- **Convex deployment:** https://tremendous-chipmunk-254.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/workflow
- **Partner stack:** convex, firecrawl, mastra, assemblyai, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, internal functions, crons, scheduled functions, file storage, realtime queries, components
- **Auth:** none
- **AI models:** openai/gpt-oss-120b (Groq) or gemini-3.5-flash-lite (Google), chosen by which key is set, with openai/gpt-oss-20b and qwen/qwen3.8-27b as answer fallbacks on Groq; AssemblyAI speech to text (streaming for spoken questions) and text to speech
- **Started:** 2026-12-21T20:50:05Z
- **Last updated:** 2026-12-27T16:39:10Z

## Partner evidence

- **Convex:** data, audio files, durable edition pipeline and live queries (`convex/schema.ts`, `convex/public.ts`, `convex/editorial/editionWorkflow.ts`, `convex/crons.ts`)
- **Firecrawl:** fetches the day's local pages for each city and searches the live web for each visitor question, cached and on daily credit budgets (`convex/sources/firecrawl.ts`, `convex/sources/gather.ts`, `convex/answer/desk.ts`)
- **Mastra:** news, city and guide editor agents with structured output, a number check, a standards editor that compares each claim with its source, and an answer desk agent for visitor questions (`convex/editorial/agents.ts`, `convex/editorial/run.ts`, `convex/answer/desk.ts`)
- **AssemblyAI:** host narration with word timings, transcription of the human recordings, live transcription of spoken questions with a short-lived token, and answers read aloud (`convex/audio/speech.ts`, `convex/audio/transcribe.ts`, `convex/voice.ts`, `src/lib/listen.ts`, `convex/answer/speak.ts`)
- **Sentry:** reports failed generation jobs from the server; a test event from production arrived (`convex/monitoring.ts`, `convex/lib/sentry.ts`)

AssemblyAI narrates the production editions. Firecrawl and Mastra (on Groq) have
run end to end against live keys on the development deployment. Sentry is set on
both deployments.

## The project

**Problem.** Arriving in a new city, you get a list of places and no idea what
today changes. A guide says which tram to catch; it does not say the tram stops
somewhere else this week. And a recording cannot answer the question you
actually have.

**Product.** One tap plays a short briefing. The host names a place, the map
moves to it, the photograph changes and the words light up as they are spoken.
A recorded local voice says a place name. Then the news changes the advice.

Then ask. Type a question about that city, or search for any other city, and the
answer is written from pages searched at that moment, with its sources, places to
show on the map and follow-up questions. You can also speak the question and have
the host read the answer.

**How it works.**

1. An hourly cron starts a morning edition where it is 6am in that city.
2. A durable workflow gathers sources (Firecrawl), edits them (Mastra),
   transcribes the recordings and narrates each line (AssemblyAI).
3. The lines are assembled into one MP3 per mode with word timings.
4. The edition is validated and published atomically. A rejected edition never
   replaces the last good one.
5. The browser reads public queries. Its one write is a question; no visitor
   can trigger an edition.
6. A question is stored, then a scheduled action searches the web, adds the
   guide, today's stories and the forecast, and has the answer desk write it.
   The page follows each stage through a live query.

**Decisions.**

- One audio file and one clock drive captions, pins, photos and chapters. There
  are no chains of timers.
- Speech is cached by a hash of voice and text, so a rerun does not pay twice.
- Coordinates and routes are looked up ahead of time and stored.
- Numbers, weekdays and months in generated lines must appear in the sources.
- A second editor reads each claim against its source and cuts what it cannot
  find there.
- Search returns the passages that match the question, so an answer costs 2
  Firecrawl credits and no page scraping.
- Figures and dates in an answer that no source contains are named under it.
- A conversation can only be read by the browser that asked, and is deleted
  after a week. Questions are rate limited per browser and per day.
- When a model is out of free quota, the next one answers.
- A hand-checked briefing stays on air until its dated events pass
  (`holdUntil`), so the morning run cannot replace it with weaker text.

**Sources.** Wikivoyage (CC BY-SA 4.0), event, transport, venue and statistics
pages (listed inside each briefing), OpenStreetMap data, OpenFreeMap tiles,
Open-Meteo weather, Wikimedia Commons photographs (`public/media/CREDITS.md`)
and recordings from OpenSLR 83 (CC BY-SA 4.0). The recordings are dataset
sentences used only to say a place name.

**Tests.** `pnpm test` runs 122 tests covering timeline sync, seeking and
chapters, audio assembly, grounding, validation, local dates and publication,
including a failed edition leaving the previous one in place, and who may ask
and read questions. The screens were
checked in a browser at 390 by 844 and 1440 by 900. On the live site, from a
private browser session, sound started about 50 ms after tapping a city.

**Problems met and fixed.**

- A first choice of Scottish recording was garbled; it was replaced.
- The map credit opened over the map on phones; it now folds after five seconds.
- Card text repeated the caption when a pin was tapped.
- The first generated editions failed validation because the weather sentence
  carried no source.
- Source pages were headline lists, so editors missed the tram change; the
  linked notices are now read as well.
- A generated Bengaluru line told listeners to use the one station that was
  closing. It passed the number check; the standards editor was added for this.
- During a deploy a missing code file came back as the HTML page with a one-year
  cache header, leaving a blank screen. Missing files now return 404 and a
  failed load reloads once.
- A security header blocked the microphone on the live site only; the site's
  own pages may now use it.
- Open-Meteo throttles shared server addresses; the browser asks directly when
  the server has no reading.
- Guide cards tied to a date would have gone stale; dated facts now live only
  in the news stories.

**Limitations.**

- Answers are only as good as what search returns, and a model can still word
  them wrongly. Old pages can appear; the answer desk is told to check years.
- Briefings exist for two cities, Edinburgh and Bengaluru. Bengaluru has no living-here chapter and
  no recorded pronunciation.
- The committed Edinburgh and Bengaluru briefings are hand written from the
  sources and are held until 29 and 31 December. Generated editions vary from
  run to run, can miss the most useful story and can still word things loosely.
- No browser-side error reporting.
- Background playback with the screen off has not been tested on a phone.
- Voice was tested with a simulated microphone in a headless browser, not yet
  on a real phone.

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

### 2026-12-27 - working tree
Deployed to Convex and to Cloudflare at citydaily.sidkhuntia.in. Added the
standards editor and the hold on hand-checked briefings, a browser fallback for
weather, and a 404 with recovery for code files that fail to load
(`convex/editorial/`, `convex/jobs.ts`, `src/lib/weather.ts`, `worker/index.js`).

### 2026-12-27 - working tree
Created the Sentry project, set its DSN on both Convex deployments and sent a
test event from production, which showed up as an issue
(`convex/monitoring.ts`). No browser-side reporting.

### 2026-12-27 - working tree
Made the app answer questions. Added an ask box on each city, a page for any
other city with live time, weather and map, and city search on the home page.
Answers come from a Firecrawl web search plus the guide, written by a Mastra
answer desk and followed live through Convex (`convex/ask.ts`, `convex/answer/`,
`src/components/ask/`, `src/screens/PlaceScreen.tsx`).

### 2026-12-27 - working tree
Added voice to questions. The microphone streams to AssemblyAI and the words
appear as they are heard; the host can read any answer aloud (`convex/voice.ts`,
`src/lib/listen.ts`, `public/pcm-worklet.js`, `convex/answer/speak.ts`).
