import { useEffect, useState, type FormEvent } from "react";
import { searchPlaces, type Place } from "../../lib/places";
import { navigate } from "../../lib/router";

interface Props {
  /** Cities with a briefing open that instead. */
  guides: { slug: string; name: string }[];
}

export function PlaceSearch({ guides }: Props) {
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
    }, 250);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [query]);

  const results = query.length >= 2 ? found : null;

  const open = (place: Place) => {
    const guide = guides.find(
      (g) => g.name.toLowerCase() === place.name.toLowerCase(),
    );
    navigate(guide ? `/${guide.slug}` : `/place/${place.id}`);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const first = results?.name === query ? results.places?.[0] : undefined;
    if (first) open(first);
  };

  return (
    <form className="finder" onSubmit={submit} role="search">
      <label htmlFor="finder-input">Going somewhere else?</label>
      <input
        id="finder-input"
        type="search"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Type any city"
        autoComplete="off"
        enterKeyHint="go"
      />
      {results && (
        <ul className="finder-results">
          {results.places?.map((place) => (
            <li key={place.id}>
              <button type="button" onClick={() => open(place)}>
                <span>{place.name}</span>
                <span className="fine">
                  {[place.region, place.country].filter(Boolean).join(", ")}
                </span>
              </button>
            </li>
          ))}
          {results.places?.length === 0 && results.name === query && (
            <li className="finder-none">No city by that name.</li>
          )}
          {results.places === null && (
            <li className="finder-none" role="alert">
              City search isn’t reachable. Try again.
            </li>
          )}
        </ul>
      )}
    </form>
  );
}
