import { Neighbourhoods } from "../components/Neighbourhoods";
import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { HomeCity } from "../../shared/types";
import { walkPath, type FeaturedArea, type WalkKind } from "../../shared/walk";
import { PlaceSearch } from "../components/ask/PlaceSearch";
import { PlayIcon, WeatherGlyph } from "../components/Icons";
import { Photo } from "../components/Photo";
import { KindSwitch } from "../components/walk/KindSwitch";
import { Wordmark } from "../components/Wordmark";
import { loadBriefing } from "../lib/briefing";
import { useCityData, useHomeData } from "../lib/data";
import { dateIn, localTime, longDate, spokenLength } from "../lib/format";
import { useAfter, useNow, useOnline } from "../lib/hooks";
import { requestPlay } from "../lib/intent";
import { navigate } from "../lib/router";
import { rememberedKind, rememberKind } from "../lib/walk";
import { describeWeather, useWeather } from "../lib/weather";
import { player } from "../player/player";

function CityTile({
  entry,
  now,
  eager,
}: {
  entry: HomeCity;
  now: number;
  eager: boolean;
}) {
  const { city, hero, edition } = entry;
  const weather = useWeather(city, entry.weather);
  const bundle = useCityData(city.slug);
  const discover =
    edition.tracks.find((t) => t.mode === "discover") ?? edition.tracks[0];
  const stale = edition.localDate < dateIn(city.timezone, now);
  const sky = weather ? describeWeather(weather.code) : null;

  useEffect(() => {
    if (discover) player.preload(discover.audioUrl);
  }, [discover]);

  const open = () => {
    // Inside the click so the browser allows sound.
    if (bundle) loadBriefing(bundle, "discover", true);
    else requestPlay(city.slug);
    navigate(`/${city.slug}`);
  };

  return (
    <li className="tile-cell">
      <h3 className="sr-only">{city.name}</h3>
      <button type="button" className="tile" onClick={open}>
        <span className="tile-photo">
          <Photo asset={hero} eager={eager} />
          <span className="tile-play" aria-hidden="true">
            <PlayIcon size={30} />
          </span>
        </span>
        <span className="tile-text">
          <span className="tile-title">
            <span className="tile-city">{city.name}</span>
            <span className="tile-country">{city.country}</span>
          </span>
          <span className="tile-facts">
            <span>
              <span className="sr-only">Local time </span>
              {localTime(city.timezone, now)}
            </span>
            {weather && sky && (
              <span className="tile-weather">
                <WeatherGlyph icon={sky.icon} />
                {Math.round(weather.temperatureC)}° {sky.label.toLowerCase()}
              </span>
            )}
            {discover && (
              <span>{spokenLength(discover.durationMs)} of radio</span>
            )}
          </span>
          <span className="tile-teaser">{edition.teaser}</span>
          {stale && (
            <span className="tile-stale">
              Edition from {longDate(edition.localDate)}
            </span>
          )}
          <span className="sr-only">. Play the briefing.</span>
        </span>
      </button>
    </li>
  );
}

/** One neighbourhood whose walk is already recorded. */
function WalkTile({
  area,
  kind,
  now,
  eager,
}: {
  area: FeaturedArea;
  kind: WalkKind;
  now: number;
  eager: boolean;
}) {
  return (
    <li className="tile-cell">
      <button
        type="button"
        className="tile walk-tile"
        onClick={() => navigate(walkPath(area, kind))}
      >
        <span className="tile-photo">
          <Photo asset={area.hero} eager={eager} alt="" />
        </span>
        <span className="tile-text">
          <span className="tile-title">
            <span className="tile-city">{area.name}</span>
            <span className="tile-country">
              {[area.city, area.country].filter(Boolean).join(", ")}
            </span>
          </span>
          <span className="tile-facts">
            <span>
              <span className="sr-only">Local time </span>
              {localTime(area.timezone, now)}
            </span>
          </span>
          {area.highlights.length > 0 && (
            <span className="tile-teaser">{area.highlights.join(", ")}</span>
          )}
        </span>
      </button>
    </li>
  );
}

function Walks({ now }: { now: number }) {
  const [kind, setKind] = useState<WalkKind>(rememberedKind);
  const featured = useQuery(api.walks.featured);
  const ready = featured?.filter((a) => a.walks.some((w) => w.kind === kind));

  const choose = (next: WalkKind) => {
    setKind(next);
    rememberKind(next);
  };

  return (
    <section className="walks" id="search" aria-labelledby="world-title">
      <h2 id="world-title">Explore another neighbourhood</h2>
      <div className="walks-start">
        <KindSwitch kind={kind} onChange={choose} />
        <PlaceSearch kind={kind} />
      </div>
      {!featured && <Skeleton />}
      {ready && ready.length > 0 && (
        <ul className="tiles walk-tiles" aria-label="Neighbourhood guides">
          {ready.map((area, i) => (
            <WalkTile
              key={area.key}
              area={area}
              kind={kind}
              now={now}
              eager={i < 3}
            />
          ))}
        </ul>
      )}
      {ready && ready.length > 0 && (
        <p className="fine walks-credit">
          Photographs:{" "}
          {ready
            .filter((a) => a.hero)
            .map(({ key, name, hero }, i) => (
              <span key={key}>
                {i > 0 && "; "}
                {name} by{" "}
                <a href={hero?.sourceUrl} target="_blank" rel="noreferrer">
                  {hero?.author}
                </a>{" "}
                (
                <a href={hero?.licenseUrl} target="_blank" rel="noreferrer">
                  {hero?.license}
                </a>
                )
              </span>
            ))}
          .
        </p>
      )}
    </section>
  );
}

function Masthead() {
  return (
    <header className="masthead">
      <h1>
        <Wordmark />
      </h1>
      <nav aria-label="Explore">
        <a href="#compare">Compare areas</a>
        <a href="#search">
          Search worldwide <span aria-hidden="true">↗</span>
        </a>
      </nav>
    </header>
  );
}

function Skeleton() {
  return (
    <ul className="tiles walk-tiles" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="tile-cell">
          <div className="tile walk-tile">
            <span className="tile-photo skeleton" />
            <span className="tile-text">
              <span className="skeleton skeleton-title" />
              <span className="skeleton skeleton-line" />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function HomeScreen() {
  const data = useHomeData();
  const now = useNow();
  const online = useOnline();
  const slow = useAfter(8000);
  const cities = data
    ? [...data].sort((a, b) => a.city.order - b.city.order)
    : undefined;

  useEffect(() => {
    document.title = "City Daily | Compare neighbourhoods in Edinburgh";
  }, []);

  return (
    <div className="home">
      <Masthead />
      <main>
        <Neighbourhoods />
        {!online && (
          <p className="notice wide" role="status">
            You’re offline. Reconnect to search for other areas.
          </p>
        )}
        <Walks now={now} />
        {!cities && slow && online && (
          <p className="notice wide" role="status">
            Still trying to reach the server.{" "}
            <button
              type="button"
              className="text-button"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </p>
        )}
        {cities && cities.length > 0 && (
          <section className="radio" aria-labelledby="radio-title">
            <h2 id="radio-title">Daily radio briefings</h2>
            <ul className="tiles" data-count={Math.min(cities.length, 6)}>
              {cities.map((entry) => (
                <CityTile
                  key={entry.city.slug}
                  entry={entry}
                  now={now}
                  eager={false}
                />
              ))}
            </ul>
          </section>
        )}
      </main>
      <footer className="home-footer">
        {cities && cities.length > 0 && (
          <p>
            Photographs:{" "}
            {cities.map(({ city, hero }, i) => (
              <span key={city.slug}>
                {i > 0 && "; "}
                {city.name} by{" "}
                <a href={hero.sourceUrl} target="_blank" rel="noreferrer">
                  {hero.author}
                </a>{" "}
                (
                <a href={hero.licenseUrl} target="_blank" rel="noreferrer">
                  {hero.license}
                </a>
                )
              </span>
            ))}
            .
          </p>
        )}
        <p>
          Every walk and briefing lists its sources, and the host voice is
          synthetic. Map data ©{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap contributors
          </a>
          . Text from Wikipedia and Wikivoyage under{" "}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC BY-SA 4.0
          </a>
          , rewritten for the ear. Timetables by{" "}
          <a href="https://transitous.org/" target="_blank" rel="noreferrer">
            Transitous
          </a>
          , prices by the{" "}
          <a
            href="https://data.worldbank.org/"
            target="_blank"
            rel="noreferrer"
          >
            World Bank
          </a>
          , weather by{" "}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
