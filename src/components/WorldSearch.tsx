import { useEffect, useState } from "react";
import {
  searchCities,
  searchNearby,
  type WorldPlace,
} from "../lib/worldPlaces";

type Results = { query: string; places: WorldPlace[] | null };
export function WorldSearch({
  city,
  kind,
  label,
  placeholder,
  choose,
}: {
  city?: WorldPlace;
  kind: "city" | "area" | "destination";
  label: string;
  placeholder: string;
  choose: (place: WorldPlace) => void;
}) {
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Results>();
  const query = value.trim();
  const open = focused && query.length >= 2;
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const request =
        kind === "city" || !city
          ? searchCities(query, ctrl.signal)
          : searchNearby(city, query, kind, ctrl.signal);
      request.then(
        (places) => {
          if (!ctrl.signal.aborted) setResult({ query, places });
        },
        () => {
          if (!ctrl.signal.aborted) setResult({ query, places: null });
        },
      );
    }, 380);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, open, kind, city, retry]);
  const matches = result?.query === query ? result.places : undefined;
  const pick = (place: WorldPlace) => {
    setValue("");
    setResult(undefined);
    setFocused(false);
    choose(place);
  };
  return (
    <form
      className="world-search"
      role="search"
      aria-label={label}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setFocused(false);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (open && matches?.length) pick(matches[0]);
      }}
    >
      <label>
        {label}
        <input
          type="search"
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            setValue(e.target.value);
            setFocused(true);
          }}
        />
      </label>
      {open && (
        <div className="place-results" aria-live="polite">
          {matches === undefined ? (
            <p>Looking for places…</p>
          ) : matches === null ? (
            <button
              type="button"
              onClick={() => {
                setResult(undefined);
                setRetry((n) => n + 1);
              }}
            >
              Search unavailable. Try again
            </button>
          ) : !matches.length ? (
            <p>No matches. Try a different spelling.</p>
          ) : (
            matches.map((place) => (
              <button type="button" key={place.key} onClick={() => pick(place)}>
                <b>{place.name}</b> <span>{place.where}</span>
              </button>
            ))
          )}
        </div>
      )}
    </form>
  );
}
