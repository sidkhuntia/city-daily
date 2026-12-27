/** Any city without a briefing: live time and weather, a map and questions. */
import { useEffect, useMemo, useState } from "react";
import type { City } from "../../shared/types";
import { AskPanel } from "../components/ask/AskPanel";
import { BackIcon, WeatherGlyph } from "../components/Icons";
import { MapStage } from "../components/city/MapStage";
import { localTime, longDate } from "../lib/format";
import { useNow } from "../lib/hooks";
import { placeById, type Place } from "../lib/places";
import { goHome } from "../lib/router";
import { describeWeather, useWeather } from "../lib/weather";

const PADDING = { top: 24, right: 24, bottom: 24, left: 24 };
const nothing = () => {};

export default function PlaceScreen({ id }: { id: number }) {
  const [place, setPlace] = useState<Place | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    placeById(id).then(
      (found) => live && setPlace(found),
      () => live && setPlace(null),
    );
    return () => {
      live = false;
    };
  }, [id]);

  useEffect(() => {
    document.title = place ? `${place.name} | City Daily` : "City Daily";
  }, [place]);

  if (!place) {
    return (
      <main className="grid min-h-dvh place-content-center justify-items-center gap-4 p-6 text-center">
        <p role="status">
          {place === null ? "That city couldn’t be loaded." : "Finding it"}
        </p>
        {place === null && (
          <button type="button" className="secondary-button" onClick={goHome}>
            See all cities
          </button>
        )}
      </main>
    );
  }
  return <Guide place={place} />;
}

function Guide({ place }: { place: Place }) {
  const now = useNow();
  const city = useMemo(
    (): City => ({
      slug: `place-${place.id}`,
      name: place.name,
      country: place.country,
      timezone: place.timezone,
      center: [place.lng, place.lat],
      zoom: 11.5,
      heroMediaKey: "",
      order: 0,
    }),
    [place],
  );
  const weather = useWeather(city, null);
  const sky = weather ? describeWeather(weather.code) : null;

  return (
    <main className="place">
      <header className="place-head">
        <button type="button" className="back-link" onClick={goHome}>
          <BackIcon size={18} />
          All cities
        </button>
        <h1 className="rail-city">{place.name}</h1>
        <p className="city-facts">
          <span>
            {[place.region, place.country].filter(Boolean).join(", ")}
          </span>
          <span>
            <span className="sr-only">Local time </span>
            {localTime(place.timezone, now)}
          </span>
          {weather && sky && (
            <span className="inline-flex items-center gap-1">
              <WeatherGlyph icon={sky.icon} size={18} />
              {Math.round(weather.temperatureC)}° {sky.label.toLowerCase()}
            </span>
          )}
        </p>
        {weather && (
          <ul className="forecast" aria-label="Forecast">
            {weather.days.map((day) => (
              <li key={day.date}>
                <span>{longDate(day.date).split(" ")[0]}</span>
                <WeatherGlyph icon={describeWeather(day.code).icon} size={22} />
                <span>
                  {day.highC}° <span className="fine">{day.lowC}°</span>
                </span>
                <span className="fine">{day.precipitationChance}% wet</span>
              </li>
            ))}
          </ul>
        )}
      </header>
      <div className="place-map">
        <MapStage
          center={city.center}
          zoom={city.zoom}
          pins={[]}
          activePinKey={null}
          selectedPinKey={null}
          route={null}
          camera={null}
          follow
          onSelectPin={nothing}
          onUserInteract={nothing}
          padding={PADDING}
        />
      </div>
      <section className="place-ask" aria-label={`Ask about ${place.name}`}>
        <AskPanel
          key={place.id}
          place={{
            kind: "place",
            id: place.id,
            name: place.name,
            country: place.country,
            timezone: place.timezone,
            lat: place.lat,
            lng: place.lng,
          }}
          cityName={place.name}
        />
      </section>
    </main>
  );
}
