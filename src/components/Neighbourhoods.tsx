import { useState } from "react";
import {
  budgetSummary,
  compareAreas,
  destinations,
  pounds,
  project,
  rentReport,
  routeDate,
  tradeoff,
  type Bedrooms,
  type Option,
} from "../lib/comparison";
import "./neighbourhoods.css";

function position(point: number[]) {
  const [x, y] = project(point);
  return { left: x / 12 + "%", top: y / 8 + "%" };
}

function Atlas({
  options,
  current,
  destination,
  choose,
}: {
  options: Option[];
  current: Option;
  destination: (typeof destinations)[number];
  choose: (id: string) => void;
}) {
  const points = current.walk.line.map((p) => project(p).join(",")).join(" ");
  return (
    <div
      className="atlas"
      role="group"
      aria-label={`Walking to ${destination.name}. Select an area to see its route.`}
    >
      <div className="atlas-sheet">
        <svg viewBox="0 0 1200 800" aria-hidden="true">
          <polyline
            fill="none"
            stroke="white"
            strokeWidth="7"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            points={points}
          />
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray="5 5"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            points={points}
          />
        </svg>
        <span
          className="atlas-end"
          style={position([destination.lon, destination.lat])}
          title={destination.name}
        />
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="atlas-label"
            data-area={o.id}
            aria-pressed={o.id === current.id}
            style={position(o.center)}
            onClick={() => choose(o.id)}
          >
            <span>{o.name}</span> {pounds(o.rent)}
          </button>
        ))}
      </div>
      <span className="atlas-north" aria-hidden="true">
        N
        <svg viewBox="0 0 18 24" width="16" height="22">
          <path d="M9 0 17 23 9 18 1 23Z" fill="currentColor" />
        </svg>
      </span>
      <div className="atlas-key">
        <span />
        {destination.name}
      </div>
    </div>
  );
}

function Profile({
  area,
  options,
  onChange,
  label,
}: {
  area: Option;
  options: Option[];
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <article className="district">
      <h3>
        <select
          aria-label={label}
          value={area.id}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </h3>
      <p className="district-facts">
        {area.postcode} · {pounds(area.rent)}/month · {area.walk.minutes} min
        walk
      </p>
      <p className="district-line">{area.character}</p>
      <dl>
        <dt>Starting the day</dt>
        <dd>{area.morning}</dd>
        <dt>After work</dt>
        <dd>{area.evening}</dd>
        <dt>Before you sign</dt>
        <dd>{area.caution}</dd>
      </dl>
      <details>
        <summary>Local sources</summary>
        <ul>
          {area.sources.map((s) => (
            <li key={s.url}>
              <a target="_blank" rel="noreferrer" href={s.url}>
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </article>
  );
}

export function Neighbourhoods() {
  const [bedrooms, setBedrooms] = useState<Bedrooms>("one");
  const [budget, setBudget] = useState("1100");
  const [destinationIndex, setDestination] = useState(0);
  const [days, setDays] = useState(3);
  const destination = destinations[destinationIndex];
  const options = compareAreas(destination, bedrooms, budget);
  const [[first, second], setPair] = useState([options[0].id, options[1].id]);
  const area = options.find((o) => o.id === first)!;
  const other = options.find((o) => o.id === second)!;
  const choose = (id: string) => setPair([id, id === second ? first : second]);
  const swapOther = (id: string) =>
    setPair([id === first ? second : first, id]);

  return (
    <section className="comparison" aria-labelledby="compare-title">
      <div className="compare-top">
        <div>
          <h2 id="compare-title">Living in Edinburgh</h2>
          <p>Compare rent and walking times.</p>
        </div>
        <div className="criteria">
          <label>
            Bedrooms
            <select
              aria-label="Bedrooms"
              value={bedrooms}
              onChange={(e) => setBedrooms(e.target.value as Bedrooms)}
            >
              <option value="one">1 bedroom</option>
              <option value="two">2 bedrooms</option>
            </select>
          </label>
          <label>
            Monthly rent limit
            <span className="rent-limit">
              £
              <input
                aria-label="Monthly rent limit in pounds"
                inputMode="numeric"
                placeholder="Any"
                value={budget}
                onChange={(e) => {
                  const next = e.target.value.replace(/[£,\s]/g, "");
                  if (/^\d{0,6}$/.test(next)) setBudget(next);
                }}
              />
            </span>
          </label>
          <label>
            Walk to
            <select
              aria-label="Walk to"
              value={destinationIndex}
              onChange={(e) => setDestination(Number(e.target.value))}
            >
              {destinations.map((d, i) => (
                <option key={d.name} value={i}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="compare-grid">
        <div className="rent-table">
          <p className="assessment" aria-live="polite">
            {budgetSummary(options)}
          </p>
          <div className="rent-cols" aria-hidden="true">
            <span>Neighbourhood</span>
            <span>Avg. rent</span>
            <span>On foot</span>
          </div>
          {options.map((o) => (
            <button
              type="button"
              key={o.id}
              aria-pressed={o.id === area.id}
              className="rent-cols"
              onClick={() => choose(o.id)}
            >
              <span>
                <strong>{o.name}</strong>
                <small>{o.postcode}</small>
              </span>
              <span>
                {pounds(o.rent)}
                <small>
                  {o.balance === null
                    ? "per month"
                    : o.balance === 0
                      ? "at limit"
                      : pounds(Math.abs(o.balance)) +
                        (o.balance > 0 ? " under" : " over")}
                </small>
              </span>
              <span>{o.walk.minutes} min</span>
            </button>
          ))}
          <a className="pair-link" href="#compare">
            Compare {area.name} and {other.name}{" "}
            <span aria-hidden="true">↓</span>
          </a>
        </div>
        <div className="route-view">
          <Atlas
            options={options}
            current={area}
            destination={destination}
            choose={choose}
          />
          <p aria-live="polite">
            <b>
              {area.anchor} to {destination.name}
            </b>
            <span>
              {(area.walk.metres / 1000).toFixed(1)} km · {area.walk.minutes}{" "}
              min
            </span>
          </p>
        </div>
      </div>
      <div className="compare-notes">
        <p>
          <a href={rentReport} target="_blank" rel="noreferrer">
            Citylets, Jul–Sep 2026
          </a>{" "}
          · Monthly averages cover whole postcode districts. Individual rents
          vary.
        </p>
        <details>
          <summary>How we estimate walking times</summary>
          <p>
            Each route starts at a local landmark. Times are one-way estimates
            from{" "}
            <a
              href="https://routing.openstreetmap.de/"
              target="_blank"
              rel="noreferrer"
            >
              OSRM
            </a>{" "}
            on {routeDate}. Round trips assume the same time in both directions.
            Check your own address, pace and access needs.
          </p>
        </details>
        <p>
          Map by <a href="https://openfreemap.org/">OpenFreeMap</a> ©{" "}
          <a href="https://openmaptiles.org/">OpenMapTiles</a>, data ©{" "}
          <a href="https://www.openstreetmap.org/copyright">
            OpenStreetMap contributors
          </a>
          .
        </p>
      </div>
      <section id="compare" className="compare-pair">
        <div className="compare-top">
          <h2>Two daily routines</h2>
          <label>
            Round trips to {destination.name}
            <select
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
        <p className="difference" aria-live="polite">
          {tradeoff(area, other, days)}
        </p>
        <div className="profiles">
          <Profile
            area={area}
            options={options}
            onChange={choose}
            label="First neighbourhood"
          />
          <Profile
            area={other}
            options={options}
            onChange={swapOther}
            label="Second neighbourhood"
          />
        </div>
      </section>
    </section>
  );
}
