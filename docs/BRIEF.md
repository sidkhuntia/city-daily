# City Daily: build brief

Pitch: **Tap a city and hear what you need to know before you arrive, including
what's happening there today.** A one-minute radio show with a map that follows
every word. Entry for Convex Build Break week 2. Deadline: Monday 28 December
2026, 1:29 PM IST. Budget $0.

## The demo that must work (a judge alone, no sign-up)

1. Home shows large photographs of the available cities.
2. One tap on Edinburgh. Prepared audio starts within 1 second.
3. Within 3 seconds the map shows a meaningful place.
4. 0-3s: "Welcome to Edinburgh. You picked quite a week."
   3-7s: Waverley station, photograph, a real Scottish recording of the name.
   7-13s: The Meadows: "On Tuesday, thousands will carry torches through the Old Town."
   13-20s: tram route and West End highlighted: "From Wednesday evening, airport
   trams will stop at the West End for the celebrations."
5. It continues by itself. The listener can pause, tap pins, replay a
   pronunciation or switch city at any time.

The dates are December 2026 examples and must be verified against sources.
Never present an expired event as upcoming.

The key differentiator: a current event changes a permanent recommendation
(e.g. "the tram you'd normally catch at St Andrew Square stops elsewhere").

## Chapters
Today (up to 3 local stories + weather), Getting around (one essential tip,
disruptions, local pronunciation), Where to stay (3 neighbourhoods, each with a
trade-off), Eat (3 dishes/places with why), Living here (1-3 sourced facts, e.g.
official rent with its exact geographic scope and period).

Two modes: **Discover <city>** (full briefing, about 60-90s) and **<city> Today**
(news, events, weather only).

## Voice
Like a knowledgeable local: warm, concise, curious, specific. Name the place
before discussing it. Explain distances in ordinary words. Mention dates
("Tuesday the 29th"). Attribute news naturally. No tourism clichés, no
exaggerated excitement, no "as you can see". Must make full sense with eyes
closed.

## Truth rules (non-negotiable)
Every factual claim has a source (URL, publisher, date read). No invented news,
events, restaurant details, coordinates or freshness. Independently written
summaries, never copied publisher text or photos. Only openly licensed or public
domain photos, with author, source URL, licence and modifications recorded.
Archive photos of past events must say their year. Dataset sentences are
pronunciation examples, never transport advice. Do not identify dialect
contributors.

## Design direction
Photographic travel magazine + local radio + atlas. Original identity, not a
SaaS landing page or dashboard. No marketing hero, signup, feature sections,
eyebrow labels, decorative badges/chips, "01/02" numbering, fake LIVE dots,
nested cards, accent stripes/borders, gratuitous gradients or glass. At most two
font families (Bricolage Grotesque for display, Newsreader for captions and
prose, both already installed via @fontsource-variable) and three body sizes.
Sentence case. Nothing under 13px above the fold. Restrained radii, neutral
borders. Transitions 140-240ms on named properties; honour
prefers-reduced-motion. No cream/terracotta and no dark-slate/neon-purple look.

Palette: paper #F6F8F7, ink #0F1B24, muted ink #536471, water #BCD5E3, park
#D3E4C8, hairline #D9DEDC, signal yellow #FFCF33 (highlighter for the spoken
word and the active pin; always with ink text).

City screen: the map is the primary surface; large photograph + name +
one-line "why" for the active place; synchronised captions; persistent player;
chapter controls; sources reachable without interrupting. Mobile (390x844):
designed on purpose, visible map, compact swipeable bottom sheet, one-handed
controls, safe-area insets.

## Audio engine
The audio element's clock is the single source of truth for captions, word
highlight, pin, photograph, chapter and progress. No chains of timers. Play,
pause, previous/next chapter, replay sentence, seek, captions, full transcript,
pronunciation replay, switching city mid-play, error recovery, never two sounds
at once, lock-screen controls. Works with the screen off.

## Architecture
React 19 + Vite + Tailwind 4 + MapLibre + OpenFreeMap on Cloudflare. Convex is
the backend: published editions via reactive queries, scheduled generation,
file storage for audio. Firecrawl reads sources, Mastra runs the editorial
steps, AssemblyAI makes host narration (with word boundaries) and transcribes
the human recordings. All keys server-side. One MP3 per edition mode with
segment and word timings. A failed edition never replaces the last good one. A
new edition never interrupts current playback. Visitors cannot trigger
generation.
