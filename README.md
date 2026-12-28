# City Daily

**Where could you live? Compare the neighbourhoods, then hear one before you go.**

![Three neighbourhoods in Bengaluru are compared by their walk to the centre. A rent is looked up for Vasanth Nagar, its source appears, and the figure is accepted. Then an audio walk through Alfama in Lisbon plays, with the map, photograph and highlighted words following the voice.](docs/demo.gif)

A new neighbourhood usually means a dozen tabs: rents, maps, timetables, forums.
City Daily puts them on one page. Pick a city and compare areas by rent, by the
walk to the place you go most, and by the nearest shop, park and station. Then
open one as a guide with a short narrated walk, for a visit or for a move.

**[Try it live](https://citydaily.sidkhuntia.in)**, no sign-in ·
[Watch the 96-second demo](https://youtu.be/ogMYCwa_61U) ·
[Build log](hackathon.md)

Built for [Build Break](https://buildbreak.sh) on Convex, with Firecrawl, Mastra,
AssemblyAI and Sentry.

## The short version

- **Any city.** Search one and it lists nearby areas with real walking routes.
- **Rents come with their source.** You read it, and you decide if it counts.
- **Any neighbourhood becomes a walk.** The first person to open it watches it
  being surveyed, written, checked and recorded, in about a minute.
- **The map follows the voice.** One audio file drives the captions, the pins and
  the photographs, word by word.
- **Ask it anything,** typed or spoken. It searches the web and lists the pages.

## AI writes, code checks

People act on this, so generated text goes through code before anyone hears or reads it.

| What could go wrong | What stops it | Where |
| --- | --- | --- |
| An invented year, price or name | A sentence is dropped if its source lacks the number or name | [`tour/script.ts`](convex/tour/script.ts), [`lib/grounding.ts`](convex/lib/grounding.ts) |
| A claim that only sounds right | A second agent must quote its evidence, and at least 70% of the quoted words must be in the source. Plain advice to movers is exempt | [`tour/script.ts`](convex/tour/script.ts) |
| A rent that is really a deposit, or another flat's | Code extracts the amounts worded as monthly; the agent can only choose among them | [`lib/rentEvidence.ts`](convex/lib/rentEvidence.ts) |
| Made-up shops and stops | Code words them from map data, with no model involved | [`tour/everyday.ts`](convex/tour/everyday.ts) |
| A figure in an answer that no page contains | It is named under the answer | [`answer/brief.ts`](convex/answer/brief.ts) |

These rules have tests, some built from real failures. A rent search once offered
150,000 rupees from a page of mixed listings; that page is now
[a test](convex/lib/rentEvidence.test.ts). They cut errors but do not remove
them: see the limitations in the [build log](hackathon.md).

## What each partner does

| Partner | What it does here | Where |
| --- | --- | --- |
| **Convex** | Database, live queries, durable workflows, scheduled jobs, audio files and rate limits | [`tour/build.ts`](convex/tour/build.ts), [`schema.ts`](convex/schema.ts), [`crons.ts`](convex/crons.ts) |
| **Firecrawl** | Searches the web for rents, residents' views and answers, and fetches the day's news | [`sources/firecrawl.ts`](convex/sources/firecrawl.ts), [`comparison.ts`](convex/comparison.ts) |
| **Mastra** | Agents that write walks, check them, pick rents and answer questions | [`lib/consult.ts`](convex/lib/consult.ts), [`tour/writer.ts`](convex/tour/writer.ts) |
| **AssemblyAI** | Narration with word timings, and live transcription of spoken questions | [`audio/speech.ts`](convex/audio/speech.ts), [`voice.ts`](convex/voice.ts) |
| **Sentry** | Reports failed jobs from the server | [`monitoring.ts`](convex/monitoring.ts) |

| Desktop | Phone |
| --- | --- |
| ![Edinburgh neighbourhoods compared by rent and walking time](docs/screenshots/app-image.png) | <img src="docs/screenshots/compare-mobile.png" alt="Choosing a neighbourhood on a phone" width="260"> |

## Compare areas

- Change the destination, bedrooms, rent limit and weekly trips, or add another
  district or landmark.
- [Photon](https://photon.komoot.io/) by Komoot finds places and nearby services
  in OpenStreetMap. Suggested areas are near the mapped centre. Coverage varies
  and some results can cross municipal boundaries.
- [OSRM](https://routing.openstreetmap.de/) estimates walking times from those
  centres and draws the selected route. Distances to local services are straight-line.
- Enter monthly rents in local currency or request a source for a neighbourhood.
  A search result can be a single listing. The estimate assumes the same rent for
  twelve months.

### Edinburgh example

Rent figures are [Citylets postcode averages for July–September 2026](https://www.citylets.co.uk/research/reports/property-rental-report-postcode-and-towns-2026-q3/?qtr=2026_Q3).
Each area uses one named landmark. The averages cover wider districts and
do not indicate current vacancies. The weekly calculation assumes the same
walking time in both directions. Walking routes use OSRM and OpenStreetMap
data. Regenerate the 15-route snapshot with Node 24 and
`node scripts/content/edinburgh-routes.mjs`. The local atlas is a Web Mercator
render of OpenFreeMap vector tiles centred at 55.951, -3.192 with a 0.21°
longitude span. This saved example works without audio or live data services.

## Walk it

- **Visiting:** the sights that have a story, in walking order, and a place to
  eat from the guidebook.
- **Moving here:** the station, supermarket, market, pharmacy and park, then what
  residents say, the rent and the price level.
- An area nobody has opened yet is surveyed, written, checked and recorded in
  about a minute. The page follows live, and the walk is kept for the next person.
- **Money** turns your income into what you would need there for the same life.

## Ask it

- Type a question about the area you are in.
- The web is searched at that moment; the answer lists the pages it used.
- Figures that no source contains are flagged.
- Places in the answer can be shown on the map.
- Speak the question instead, and have the host read the answer (AssemblyAI).

## Daily radio briefings

Edinburgh and Bengaluru also have a one-minute briefing.

- The briefing starts at once from a prepared audio file.
- The map moves to each place as it is named, and the photograph changes.
- A recorded Scottish voice says "Edinburgh Waverley Station".
- Today's news changes the advice: the tram you would normally take stops
  somewhere else this week.
- Every fact has a source you can open.

## Architecture

```
open a walk ─► Convex workflow ─► survey ──────► write + check ─► narrate ─► live query
                                  open map,      Mastra           AssemblyAI
                                  guidebooks,
                                  Firecrawl
crons ─► Convex workflow ─► gather ─► edit ─► transcribe ─► narrate ─► assemble ─► publish
                            Firecrawl  Mastra      AssemblyAI              MP3 + timings
React 19 + Vite + Tailwind 4 ◄── public queries (reactive) ◄── published editions
ask ─► scheduled action ─► Firecrawl search ─► Mastra answer desk ─► live query
MapLibre over OpenFreeMap        one audio element drives captions, map and photos
```

- **Convex** stores content, audio and editions, runs the pipeline with the
  Workflow and Rate Limiter components, and serves live queries and a
  rate-limited `ask` and `open` mutations.
- **Firecrawl** fetches local pages, cached, on a daily credit budget.
- **Mastra** agents write and check the walks, and act as news, city and guide editors. Generated numbers and
  dates are checked against the sources.
- **AssemblyAI** narrates the host with word timings and transcribes the
  recordings.
- **Sentry** receives failed generation jobs from the server.

A standards editor reads generated claims against their sources, and
hand-checked briefings are held until their dated events pass. Build details and
limitations are in [hackathon.md](hackathon.md).

## Run it

```sh
pnpm install
pnpm dev            # Convex backend and Vite
node scripts/seed/seed.mjs edinburgh bengaluru
pnpm test
pnpm build
```

Seeding publishes a briefing only when `ASSEMBLYAI_API_KEY` is set, because the
host has to be narrated.

To put a walk on the front page (or make it again), with the area's
OpenStreetMap key:

```sh
npx convex run walks:feature '{"key":"w945061630","kind":"visit","order":1}'
```

To generate a fresh edition:

```sh
npx convex run jobs:startEdition '{"citySlug":"edinburgh"}'
```

## Environment variables

Web client: `VITE_CONVEX_URL`, `CONVEX_DEPLOYMENT`.

Server, set with `npx convex env set NAME value`: `ASSEMBLYAI_API_KEY`,
`FIRECRAWL_API_KEY`, one of `GROQ_API_KEY` or `GOOGLE_GENERATIVE_AI_API_KEY`,
and optionally `EDITORIAL_MODEL` and `SENTRY_DSN`.

## Credits

Photographs are from Wikimedia Commons; authors and licences are listed in
[public/media/CREDITS.md](public/media/CREDITS.md) and in the app. Recordings
are from the UK and Ireland English Dialect speech data set, Google
([OpenSLR 83](https://www.openslr.org/83/), CC BY-SA 4.0). Travel facts draw on
Wikipedia and Wikivoyage (CC BY-SA 4.0). Timetables by
[Transitous](https://transitous.org/sources/), purchasing power by the World
Bank, [rates by Exchange Rate API](https://www.exchangerate-api.com), airports by
OurAirports. Walk photographs name their author and licence in the app. Map data © OpenStreetMap contributors, tiles by
OpenFreeMap. Weather by [Open-Meteo](https://open-meteo.com/).
