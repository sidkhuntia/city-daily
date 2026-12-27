import { useEffect, useState, type FormEvent } from "react";
import { walkPath, type WalkKind } from "../../../shared/walk";
import { searchPlaces, type Place } from "../../lib/places";
import { navigate } from "../../lib/router";

export function PlaceSearch({ kind }: { kind: WalkKind }) {
  const [name, setName] = useState("");
  const [found, setFound] = useState<{
    name: string;
    places: Place[] | null;
  } | null>(null);
  const query = name.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      searchPlaces(query, abort.signal).then(
        (places) => setFound({ name: query, places }),
        () => {
          if (!abort.signal.aborted) setFound({ name: query, places: null });
        },
      );
    }, 300);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [query]);

  const results = query.length >= 2 ? found : null;
  const open = (place: Place) => navigate(walkPath(place, kind));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const first = results?.name === query ? results.places?.[0] : undefined;
    if (first) open(first);
  };

  return (
    <form className="finder" onSubmit={submit} role="search">
      <label htmlFor="finder-input">Which neighbourhood or city?</label>
      <input
        id="finder-input"
        type="search"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Try Shoreditch, Lisbon or Bandra"
        autoComplete="off"
        enterKeyHint="go"
      />
      {results && (
        <ul className="finder-results">
          {results.places?.map((place) => (
            <li key={place.key}>
              <button type="button" onClick={() => open(place)}>
                <span>{place.name}</span>
                <span className="fine">{place.where}</span>
              </button>
            </li>
          ))}
          {results.places?.length === 0 && results.name === query && (
            <li className="finder-none">No place by that name.</li>
          )}
          {results.places === null && (
            <li className="finder-none" role="alert">
              Place search isn’t reachable. Try again.
            </li>
          )}
        </ul>
      )}
    </form>
  );
}
