# City Daily

Compare five Edinburgh neighbourhoods by rent and walking time. Choose a
bedroom count, monthly rent limit and destination, then compare two daily routines.
Worldwide search opens a written guide with an optional audio walk.

## Edinburgh comparison

Rent figures are [Citylets postcode averages for July–September 2026](https://www.citylets.co.uk/research/reports/property-rental-report-postcode-and-towns-2026-q3/?qtr=2026_Q3).
Each area uses one named landmark. The averages cover wider districts and
do not indicate current vacancies. The weekly calculation assumes the same
walking time in both directions. Walking routes use OSRM and OpenStreetMap
data. Regenerate the 15-route snapshot with Node 24 and
`node scripts/content/edinburgh-routes.mjs`. The local atlas is a Web Mercator
render of OpenFreeMap vector tiles centred at 55.951, -3.192 with a 0.21°
longitude span. The comparison works without audio or live data services.

**Live app:** https://citydaily.sidkhuntia.in

| Desktop                                                                                             | Phone                                                                                                         |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| ![Edinburgh postcode rents and walking times](docs/screenshots/compare-desktop.png) | <img src="docs/screenshots/compare-mobile.png" alt="Choosing a neighbourhood on a phone" width="260"> |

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
