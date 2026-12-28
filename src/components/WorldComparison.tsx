import { useCallback, useEffect, useMemo, useState } from "react";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { CURRENCIES } from "../../convex/data/currencies";
import { walkPath } from "../../shared/walk";
import type { Pin } from "../../shared/types";
import { navigate } from "../lib/router";
import { sessionId } from "../lib/session";
import {
  dailyPlaces,
  discoverDistricts,
  distanceKm,
  osmLink,
  type WorldPlace,
} from "../lib/worldPlaces";
import {
  compareWeek,
  walkingLine,
  walkingTimes,
  type WalkTime,
} from "../lib/worldRoutes";
import { MapStage } from "./city/MapStage";
import { WorldSearch } from "./WorldSearch";

function useLookup<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{
    load: typeof load;
    attempt: number;
    value: T | null;
  }>();
  useEffect(() => {
    const ctrl = new AbortController();
    const done = (value: T | null) => {
      if (!ctrl.signal.aborted) setAnswer({ load, attempt, value });
    };
    const timer = window.setTimeout(() => {
      void load(ctrl.signal).then(done, () => done(null));
    }, 200);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [load, attempt]);
  return {
    value:
      answer?.load === load && answer.attempt === attempt
        ? answer.value
        : undefined,
    retry: () => setAttempt((n) => n + 1),
  };
}

function RouteMap({
  area,
  target,
  time,
}: {
  area: WorldPlace;
  target: WorldPlace;
  time?: WalkTime;
}) {
  const { value: route, retry } = useLookup(
    useCallback(
      (signal: AbortSignal) => walkingLine(area, target, signal),
      [area, target],
    ),
  );
  const [focus, setFocus] = useState<string | null>(null);
  const pins = useMemo(
    () =>
      [area, target].map((p, i): Pin => ({
        key: String(i),
        name: p.name,
        coordinates: p.center,
        kind: i ? "landmark" : "neighbourhood",
        description: i ? "Destination" : "Start",
        coordinateSource: "OpenStreetMap",
        source: {
          url: osmLink(p.key),
          title: p.name,
          publisher: "OpenStreetMap",
        },
      })),
    [area, target],
  );
  const straight = distanceKm(area.center, target.center);
  return (
    <div className="route-view">
      <div className="atlas world-map">
        <MapStage
          center={area.center}
          zoom={13}
          pins={pins}
          activePinKey={null}
          selectedPinKey={focus}
          route={route ?? null}
          camera={route ? null : { zoom: 13 }}
          follow
          onSelectPin={(key) => setFocus((prev) => (prev === key ? null : key))}
          onUserInteract={() => {}}
          padding={{ top: 28, right: 12, bottom: 30, left: 12 }}
        />
      </div>
      <p>
        <b>
          {area.name} to {target.name}
        </b>
        <span>
          {time
            ? `${(time.metres / 1000).toFixed(1)} km · ${time.minutes} min on foot`
            : `${straight.toFixed(1)} km in a straight line`}
        </span>
      </p>
      {route === null && (
        <button type="button" className="text-button" onClick={retry}>
          Retry route map
        </button>
      )}
    </div>
  );
}

type Quote = { text: string; amount: number; url: string; retrievedAt: number };
type Price = {
  amount: string;
  quote?: Quote | null;
  status?: "loading" | "error";
  used?: boolean;
};
type Change = (patch: Partial<Price>) => void;

function Amount({
  label,
  value,
  placeholder,
  change,
}: {
  label: string;
  value: string;
  placeholder: string;
  change: (value: string) => void;
}) {
  return (
    <input
      aria-label={label}
      value={value}
      inputMode="numeric"
      placeholder={placeholder}
      onChange={(e) => {
        const digits = e.target.value.replace(/[,\s]/g, "");
        if (/^\d{0,12}$/.test(digits)) change(digits);
      }}
    />
  );
}

function Rent({
  place,
  beds,
  currency,
  price,
  update,
}: {
  place: WorldPlace;
  beds: 1 | 2;
  currency: string;
  price: Price;
  update: Change;
}) {
  const lookup = useAction(api.comparison.rent);
  const find = async () => {
    update({ status: "loading", quote: undefined, used: false });
    try {
      const quote = await lookup({
        sessionId: sessionId(),
        district: place.name,
        city: place.city,
        countryCode: place.countryCode,
        bedrooms: beds,
      });
      update({ quote: quote ?? null, status: undefined });
    } catch {
      update({ status: "error" });
    }
  };
  const { quote, status } = price;
  return (
    <div className="local-rent">
      <label>
        Monthly rent ({currency})
        <Amount
          label={`Monthly rent in ${place.name}`}
          value={price.amount}
          placeholder="Enter a price"
          change={(amount) => update({ amount, used: false })}
        />
      </label>
      {!place.landmark && (
        <button
          className="text-button"
          type="button"
          disabled={status === "loading"}
          onClick={() => void find()}
        >
          {status === "loading" ? "Searching…" : "Find a rent source"}
        </button>
      )}
      {status === "error" && (
        <p role="status">
          Rent search is busy. Enter a price or try again later.
        </p>
      )}
      {quote === null && (
        <p role="status">
          No clear monthly figure found for this area and bedroom count.
        </p>
      )}
      {quote && (
        <div className="quote">
          <p>
            Search result from{" "}
            <a href={quote.url} target="_blank" rel="noreferrer">
              {new URL(quote.url).hostname}
            </a>
            , retrieved {new Date(quote.retrievedAt).toISOString().slice(0, 10)}
          </p>
          <p>{quote.text}</p>
          {price.used ? (
            <p>Using this source for the comparison.</p>
          ) : (
            <button
              type="button"
              className="text-button"
              onClick={() =>
                update({ ...price, amount: String(quote.amount), used: true })
              }
            >
              Use {currency} {quote.amount.toLocaleString("en")}/month
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Everyday({ area }: { area: WorldPlace }) {
  const { value: spots, retry } = useLookup(
    useCallback((signal: AbortSignal) => dailyPlaces(area, signal), [area]),
  );
  return (
    <>
      <h4>Daily stops</h4>
      {spots === undefined ? (
        <p role="status">Checking nearby places…</p>
      ) : spots === null ? (
        <button className="text-button" type="button" onClick={retry}>
          Retry local lookup
        </button>
      ) : spots.length === 0 ? (
        <p>No nearby services were returned by the map.</p>
      ) : (
        <>
          <p className="fine">
            Straight-line distances from{" "}
            <a href={osmLink(area.key)} target="_blank" rel="noreferrer">
              the mapped centre
            </a>
            . Check crossings and opening hours.
          </p>
          <ul>
            {spots.map((spot) => (
              <li key={spot.key}>
                <span>
                  {spot.label} ·{" "}
                  <a href={osmLink(spot.key)} target="_blank" rel="noreferrer">
                    {spot.name}
                  </a>
                </span>
                <span>{spot.metres} m</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!area.landmark && (
        <button
          type="button"
          className="text-button"
          onClick={() => navigate(walkPath(area, "move"))}
        >
          Explore {area.name} →
        </button>
      )}
    </>
  );
}

type Row = { area: WorldPlace; time?: WalkTime; price: Price; update: Change };
function recommendation(rows: Row[], budget: string) {
  const priced = rows.filter((r) => r.price.amount);
  const available = budget
    ? priced.filter((r) => Number(r.price.amount) <= Number(budget))
    : rows;
  const options = available
    .filter((r) => r.time !== undefined)
    .sort((a, b) => a.time!.minutes - b.time!.minutes);
  if (budget && !priced.length)
    return "Add rents or check sources below to see which areas fit your budget.";
  if (!available.length)
    return "All entered rents exceed your limit. Areas without a price are still unknown.";
  if (!options.length) return "No walking times available for these options.";
  const best = options[0];
  if (options.length === 1)
    return `${best.area.name} has a ${best.time!.minutes} min walk${budget ? " and fits your rent limit" : ""}.`;
  return `${best.area.name} has the shortest walk of ${options.length} ${budget ? "priced areas within budget" : "routes"}, about ${best.time!.minutes} minutes each way.`;
}

export function WorldComparison({ city }: { city: WorldPlace }) {
  const { value: found, retry } = useLookup(
    useCallback(
      (signal: AbortSignal) => discoverDistricts(city, signal),
      [city],
    ),
  );
  const [extra, setExtra] = useState<WorldPlace[]>([]);
  const [target, setTarget] = useState(city);
  const [pair, setPair] = useState<[string?, string?]>([]);
  const [prices, setPrices] = useState<Record<string, Price>>({});
  const [beds, setBeds] = useState<1 | 2>(1);
  const [budget, setBudget] = useState("");
  const [days, setDays] = useState(3);
  const currency = CURRENCIES[city.countryCode] ?? "local currency";
  const money = (n: number) =>
    n.toLocaleString("en", {
      style: "currency",
      currency: CURRENCIES[city.countryCode] ?? "XXX",
      maximumFractionDigits: 0,
    });
  const areas = useMemo(
    () =>
      [...extra, ...(found ?? [])]
        .filter(
          (area, i, all) =>
            all.findIndex((p) => p.key === area.key || p.name === area.name) ===
            i,
        )
        .slice(0, 10),
    [extra, found],
  );
  const { value: times, retry: retryTimes } = useLookup(
    useCallback(
      (signal: AbortSignal) =>
        areas.length
          ? walkingTimes(areas, target, signal)
          : Promise.resolve({} as Record<string, WalkTime>),
      [areas, target],
    ),
  );
  const rows = areas.map((area): Row => {
    const key = area.key + ":" + beds;
    return {
      area,
      time: times?.[area.key],
      price: prices[key] ?? { amount: "" },
      update: (patch) => {
        setPrices((last) => ({
          ...last,
          [key]: { ...(last[key] ?? { amount: "" }), ...patch },
        }));
      },
    };
  });
  const a = rows.find((r) => r.area.key === pair[0]) ?? rows[0];
  const b =
    rows.find((r) => r.area.key === pair[1] && r !== a) ??
    rows.find((r) => r !== a);
  const choose = (id: string) =>
    setPair([id, id === b?.area.key ? a?.area.key : b?.area.key]);
  const add = (place: WorldPlace) => {
    const exists = areas.find(
      (p) => p.name === place.name || p.key === place.key,
    );
    if (!exists) setExtra((prev) => [place, ...prev].slice(0, 10));
    const id = exists?.key ?? place.key;
    setPair([id, a?.area.key === id ? b?.area.key : a?.area.key]);
  };
  const gap =
    a?.price.amount && b?.price.amount
      ? Number(a.price.amount) - Number(b.price.amount)
      : null;
  return (
    <section className="comparison world">
      <div className="compare-top">
        <div>
          <h2>Living in {city.name}</h2>
          <p>{city.where || city.country}</p>
        </div>
        <div className="criteria">
          <label>
            Bedrooms
            <select
              aria-label="Bedrooms"
              value={beds}
              onChange={(e) => setBeds(e.target.value === "1" ? 1 : 2)}
            >
              <option value="1">1 bedroom</option>
              <option value="2">2 bedrooms</option>
            </select>
          </label>
          <label>
            Monthly limit ({currency})
            <span className="rent-limit">
              <Amount
                label="Monthly rent limit"
                value={budget}
                placeholder="Any"
                change={setBudget}
              />
            </span>
          </label>
        </div>
      </div>
      <div className="customise">
        <WorldSearch
          city={city}
          kind="area"
          label="Add a neighbourhood or landmark"
          placeholder="Search nearby"
          choose={add}
        />
        <WorldSearch
          city={city}
          kind="destination"
          label="Change walking destination"
          placeholder="Station or landmark"
          choose={setTarget}
        />
      </div>
      <div className="target-line">
        Walking to{" "}
        <b>{target === city ? city.name + " centre" : target.name}</b>{" "}
        {target !== city && (
          <button
            type="button"
            className="text-button"
            onClick={() => setTarget(city)}
          >
            Reset to centre
          </button>
        )}
      </div>
      {found === undefined && (
        <p role="status">Finding neighbourhoods near {city.name}…</p>
      )}
      {found === null && (
        <p role="status">
          Automatic lookup unavailable. Search for a place above or{" "}
          <button type="button" className="text-button" onClick={retry}>
            try again
          </button>
          .
        </p>
      )}
      {found && areas.length < 2 && (
        <p role="status">
          Few districts are mapped here. Add local landmarks above to compare
          two places.
        </p>
      )}
      {a && (
        <>
          <div className="compare-grid">
            <div className="rent-table">
              <p className="assessment" aria-live="polite">
                {times === undefined
                  ? "Checking walking routes…"
                  : recommendation(rows, budget)}
              </p>
              {times === null && (
                <button
                  type="button"
                  className="text-button"
                  onClick={retryTimes}
                >
                  Retry walking times
                </button>
              )}
              <div className="rent-cols">
                <span>Neighbourhood</span>
                <span>Rent ({currency})</span>
                <span>On foot</span>
              </div>
              {rows.map((r) => (
                <div
                  className="rent-cols world-row"
                  key={r.area.key}
                  data-selected={a === r}
                >
                  <button
                    type="button"
                    aria-pressed={a === r}
                    onClick={() => choose(r.area.key)}
                  >
                    <strong>{r.area.name}</strong>
                  </button>
                  <span>
                    <Amount
                      label={"Compare monthly rent in " + r.area.name}
                      value={r.price.amount}
                      placeholder="Add rent"
                      change={(amount) => r.update({ amount, used: false })}
                    />
                    {r.price.amount && budget && (
                      <small>
                        {Number(r.price.amount) > Number(budget)
                          ? "Over limit"
                          : "Within limit"}
                      </small>
                    )}
                  </span>
                  <span>
                    {r.time
                      ? r.time.minutes + " min"
                      : times === undefined
                        ? "…"
                        : "Unknown"}
                  </span>
                </div>
              ))}
              <a className="pair-link" href="#compare">
                {b
                  ? `Compare ${a.area.name} and ${b.area.name}`
                  : "Check local rent"}{" "}
                ↓
              </a>
            </div>
            <RouteMap
              key={a.area.key + target.key}
              area={a.area}
              target={target}
              time={a.time}
            />
          </div>
          <div className="compare-notes">
            <p>
              Times from mapped centres via{" "}
              <a href="https://routing.openstreetmap.de/">OSRM</a>. Nearby areas
              may cross city limits.
            </p>
            <p>
              Enter monthly rents or review a source in the comparison below.
            </p>
          </div>
          <section className="compare-pair" id="compare">
            <div className="compare-top">
              <h2>{b ? "Two daily routines" : "Daily routine"}</h2>
              <label>
                Round trips to{" "}
                {target === city ? city.name + " centre" : target.name}
                <select
                  aria-label="Round trips per week"
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option value={n} key={n}>
                      {n} {n === 1 ? "day" : "days"} a week
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {b && (
              <p className="difference" aria-live="polite">
                {gap !== null &&
                  (gap === 0
                    ? "The rents are equal. "
                    : `${gap < 0 ? a.area.name : b.area.name} costs ${money(Math.abs(gap))} less each month (${money(Math.abs(gap) * 12)} a year). `)}
                {compareWeek(
                  a.area.name,
                  b.area.name,
                  days,
                  a.time?.minutes,
                  b.time?.minutes,
                )}
              </p>
            )}
            <p className="fine">
              Compare {beds}-bedroom homes in {currency}. A search result can be
              a single listing. Check the source before using it. Return walks
              assume the same route.
            </p>
            <div className="profiles">
              {rows.length > 0 &&
                [a, b].map(
                  (r, i) =>
                    r && (
                      <article key={i} className="district">
                        <h3>
                          <select
                            aria-label={
                              i ? "Second neighbourhood" : "First neighbourhood"
                            }
                            value={r.area.key}
                            onChange={(e) => {
                              const id = e.target.value;
                              if (i)
                                setPair([
                                  a.area.key === id ? b!.area.key : a.area.key,
                                  id,
                                ]);
                              else choose(id);
                            }}
                          >
                            {areas.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </h3>
                        <Rent
                          place={r.area}
                          price={r.price}
                          update={r.update}
                          beds={beds}
                          currency={currency}
                        />
                        <Everyday area={r.area} />
                      </article>
                    ),
                )}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
