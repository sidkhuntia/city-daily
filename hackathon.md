# Hackathon log

- **Project:** City Daily
- **Event:** Build Break
- **What it does:** Compare neighbourhoods in any city by rent, walking time and daily stops, then open one as a guide with a short narrated walk, for a visit or for a move.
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
- **Last updated:** 2026-12-28T05:32:00Z

## Partner evidence

- **Convex:** data, audio files, durable edition pipeline and live queries (`convex/schema.ts`, `convex/walks.ts`, `convex/tour/build.ts`, `convex/editorial/editionWorkflow.ts`, `convex/crons.ts`)
- **Firecrawl:** fetches the day's local pages for each city and searches the live web for each visitor question, for rents (in walks and in the neighbourhood comparison) and for what residents say, cached and on daily credit budgets (`convex/sources/firecrawl.ts`, `convex/comparison.ts`, `convex/tour/writer.ts`, `convex/answer/desk.ts`)
- **Mastra:** a walk writer and a checker that must quote its evidence, news, city and guide editor agents with structured output, a number check, a standards editor that compares each claim with its source, an answer desk agent for visitor questions, and an agent that picks one priced rental from search results (`convex/comparison.ts`, `convex/tour/writer.ts`, `convex/tour/script.ts`, `convex/lib/consult.ts`, `convex/editorial/agents.ts`, `convex/answer/desk.ts`)
- **AssemblyAI:** host narration with word timings, transcription of the human recordings, live transcription of spoken questions with a short-lived token, and answers read aloud (`convex/audio/speech.ts`, `convex/tour/record.ts`, `convex/audio/transcribe.ts`, `convex/voice.ts`, `src/lib/listen.ts`, `convex/answer/speak.ts`)
- **Sentry:** reports failed generation jobs from the server; a test event from production arrived (`convex/monitoring.ts`, `convex/lib/sentry.ts`)

AssemblyAI narrates the production editions. Firecrawl and Mastra (on Groq) have
run end to end against live keys on the development deployment. Sentry is set on
both deployments.

## The project

**Problem.** Someone visiting a neighbourhood wants its stories in walking
order. Someone moving there wants to know where the weekly shop is, how long the
commute takes and what their salary is worth. Today that is a dozen tabs.

**Product.** The home page asks "Where could you live?". Pick a city and it lists
nearby areas with the walk to a destination you choose, the rent you enter or
look up, and the nearest park, supermarket, pharmacy and station. Two areas can
be set side by side. Edinburgh is a worked example with published rents.

Then open an area as a guide and choose Visiting or Moving here.
The app reads the open map and guidebooks, plans a walk along real streets,
writes it, checks it and records it in about a minute. Then it plays: the map
moves to each stop, the photograph changes and the words light up as spoken.
A mover's walk goes to the station, the supermarket, the market, the pharmacy
and the park, then says what residents complain about, the rent and the price
level. Beside it are See, Eat, Groceries, Getting around, Money and Ask.

Edinburgh and Bengaluru also have a daily one-minute radio briefing.

**How a walk is made** (`convex/tour/`)

1. The first visitor to open an area starts a durable Convex workflow. Everyone
   who opens it follows the same rows live, and it is stored for the next one.
2. Survey: one OpenStreetMap request for shops, stops and sights; Wikidata,
   Wikipedia, Wikivoyage and Commons for what they are and photographs; public
   timetables for the airport and commute; World Bank prices. Rent and
   residents' views come from Firecrawl searches.
3. Stops are chosen and put in the shortest order, on a real footpath route.
4. A Mastra agent writes. Code drops any sentence with a number or name that its
   source lacks. A second agent, on another model, must quote its evidence, and
   code checks that the quote is in the source.
5. Shops, stops, journeys and prices are worded by code from the data alone.
6. AssemblyAI narrates and the lines become one MP3 with word timings.

**How a rent is looked up** (`convex/comparison.ts`)

A visitor asks for one area at a time. Firecrawl searches the web, and code keeps
only results that state a monthly amount for that area, bedroom count and
currency. Listing pages with conflicting prices are dropped. A Mastra agent picks
one of the amounts left. The figure is shown with its source and counts only
after the visitor confirms it.

**How a briefing is made**

1. An hourly cron starts a morning edition where it is 6am in that city.
2. A durable workflow gathers sources (Firecrawl), edits them (Mastra),
   transcribes the recordings and narrates each line (AssemblyAI).
3. The lines are assembled into one MP3 per mode with word timings.
4. The edition is validated and published atomically. A rejected edition never
   replaces the last good one.
5. The browser reads public queries. It can write a question or open a walk,
   both rate limited; no visitor can trigger an edition.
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

**Sources.** Wikipedia and Wikivoyage (CC BY-SA 4.0), Wikidata, Transitous
timetables, World Bank purchasing power, ExchangeRate-API, OurAirports, event, transport, venue and statistics
pages (listed inside each briefing), OpenStreetMap data, OpenFreeMap tiles,
Open-Meteo weather, Wikimedia Commons photographs (`public/media/CREDITS.md`)
and recordings from OpenSLR 83 (CC BY-SA 4.0). The recordings are dataset
sentences used only to say a place name.

**Tests.** `pnpm test` runs 164 tests covering rent evidence, neighbourhood comparison and routes, who may open a walk, stop choice, opening
hours, invented facts being dropped, timeline sync, seeking and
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

- The checker agent refused nearly every sentence, then passed nearly every one;
  it now has to give a quote for each, which code looks up.
- A model writing about shops invented tiny tables and carts in narrow lanes, so
  code words those stops from map data.
- The best-known map server turned out to be reserved for map editors, so walks
  use two public servers that allow any project.
- Airport times were planned on a bank holiday timetable and came out twice as
  long; journeys now use an ordinary Wednesday.
- A rent lookup offered 150,000 rupees from a listings page that mixed prices for
  different homes; each figure must now be worded as monthly itself.
- An answer gave the airport route in the wrong direction; the reverse trip is
  now spelled out for it.

**Limitations.**

- A walk is as good as the open map there. Hours can be missing or old, and
  restaurants have no ratings; only guidebook picks are marked.
- Price comparisons are national averages, and rent is one web search, which can
  be a single listing or find nothing.
- Compared areas are the ones mapped near the centre and can cross city limits.
  Walking times start at each area's mapped centre.
- Nobody has walked the routes. They follow mapped footpaths.
- Everything runs on free services, so new walks are limited per day and can
  wait when a service is busy.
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

### 2026-12-27 - working tree

Added narrated neighbourhood walks for visitors and movers, made on demand for
any area. A Convex workflow surveys the open map and guidebooks, a Mastra writer
and checker produce the text, code words the practical stops, and AssemblyAI
narrates it (`convex/tour/`, `convex/walks.ts`, `shared/walk.ts`). The new walk
screen has the map, stops, food, groceries, transport, money and questions
(`src/screens/WalkScreen.tsx`, `src/components/walk/`). It replaces the page for
cities without a briefing, and the home page now opens with place search and
ready walks.

### 2026-12-28 - f31f339

Added a neighbourhood comparison for Edinburgh: five areas with published
postcode rents and stored walking routes, set side by side as weekly routines
(`src/components/Neighbourhoods.tsx`, `src/lib/comparison.ts`,
`src/lib/edinburgh.ts`). Guides now open with a written overview, with audio
optional (`src/components/walk/Overview.tsx`).

### 2026-12-28 - 8523d3c

Opened the comparison to cities worldwide and made it the start of the home
page, with live place search, walking routes and nearby daily stops
(`src/components/WorldComparison.tsx`, `src/lib/worldPlaces.ts`,
`src/lib/worldRoutes.ts`). A Convex action finds a sourced rent with Firecrawl
and Mastra, and code rejects a figure its source does not state
(`convex/comparison.ts`, `convex/lib/rentEvidence.ts`).

### 2026-12-28 - working tree

Fixed the rent lookup, which could take a figure from a page of mixed listings.
Code now extracts the amounts stated as monthly and the agent may only choose
among them. The failing search result is a test (`convex/lib/rentEvidence.ts`,
`convex/lib/rentEvidence.test.ts`, `convex/comparison.ts`).
