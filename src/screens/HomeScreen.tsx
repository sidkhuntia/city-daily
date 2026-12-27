import { useEffect } from "react";
import type { HomeCity } from "../../shared/types";
import { PlaceSearch } from "../components/ask/PlaceSearch";
import { PlayIcon, WeatherGlyph } from "../components/Icons";
import { Photo } from "../components/Photo";
import { Wordmark } from "../components/Wordmark";
import { loadBriefing } from "../lib/briefing";
import { useCityData, useHomeData } from "../lib/data";
import { dateIn, localTime, longDate, spokenLength } from "../lib/format";
import { useAfter, useNow, useOnline } from "../lib/hooks";
import { requestPlay } from "../lib/intent";
import { navigate } from "../lib/router";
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
      <h2 className="sr-only">{city.name}</h2>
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

function Masthead({ date }: { date: string | null }) {
  return (
    <header className="masthead">
      <h1>
        <Wordmark />
      </h1>
      <div className="masthead-side">
        {date && <p className="masthead-date">{longDate(date)}</p>}
        <p className="masthead-line">
          Hear a city’s briefing, then ask it anything.
        </p>
      </div>
    </header>
  );
}

function Skeleton() {
  return (
    <ul className="tiles" data-count="2" aria-hidden="true">
      {[0, 1].map((i) => (
        <li key={i} className="tile-cell">
          <div className="tile">
            <span className="tile-photo skeleton" />
            <span className="tile-text">
              <span className="skeleton skeleton-title" />
              <span className="skeleton skeleton-line" />
              <span className="skeleton skeleton-line short" />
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
  const date = cities?.length
    ? cities.reduce(
        (latest, c) =>
          c.edition.localDate > latest ? c.edition.localDate : latest,
        "",
      )
    : null;

  useEffect(() => {
    document.title = "City Daily: hear a city before you arrive";
  }, []);

  return (
    <div className="home">
      <Masthead date={date} />
      <main>
        {!online && (
          <p className="notice wide" role="status">
            You’re offline.{" "}
            {cities
              ? "Briefings that haven’t downloaded may not play."
              : "Reconnect to see today’s editions."}
          </p>
        )}
        {!cities && (
          <>
            <Skeleton />
            <p className="sr-only" role="status">
              Loading today’s editions
            </p>
            {slow && online && (
              <p className="notice wide" role="status">
                Still trying to reach the newsroom.{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => window.location.reload()}
                >
                  Try again
                </button>
              </p>
            )}
          </>
        )}
        {cities?.length === 0 && (
          <div className="empty">
            <p className="empty-title">No editions yet</p>
            <p>
              The first briefing is still being prepared. This page updates by
              itself when it arrives.
            </p>
          </div>
        )}
        {cities && cities.length > 0 && (
          <ul className="tiles" data-count={Math.min(cities.length, 6)}>
            {cities.map((entry, i) => (
              <CityTile
                key={entry.city.slug}
                entry={entry}
                now={now}
                eager={i < 3}
              />
            ))}
          </ul>
        )}
        {cities && (
          <PlaceSearch
            guides={cities.map(({ city }) => ({
              slug: city.slug,
              name: city.name,
            }))}
          />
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
          Every briefing lists its sources. Weather by{" "}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
          . The host voice is synthetic. Map data ©{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap contributors
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
