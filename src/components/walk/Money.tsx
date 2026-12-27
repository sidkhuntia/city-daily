/** Rent, and what an income at home is worth here. */
import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import {
  exchanged,
  priceLevel,
  sameLife,
  type AreaView,
  type Economy,
  type WalkKind,
} from "../../../shared/walk";

const HOME_KEY = "city-daily:home";

function money(amount: number, currency: string): string {
  // Three figures are as much as these estimates deserve.
  const step =
    10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, amount))) - 2);
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-GB", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Math.round(amount / step) * step);
}

function guessHome(list: Economy[], there: string): string {
  const known = (code: string | undefined | null) =>
    code && code !== there && list.some((e) => e.code === code) ? code : null;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(HOME_KEY);
  } catch {
    // Storage is blocked; the browser's language is a fair guess.
  }
  const region = new Intl.Locale(navigator.language).maximize().region;
  return known(saved) ?? known(region) ?? known("US") ?? known("GB") ?? "IN";
}

function Converter({ list, there }: { list: Economy[]; there: Economy }) {
  const [homeCode, setHomeCode] = useState(() => guessHome(list, there.code));
  const home = list.find((e) => e.code === homeCode) ?? list[0];
  const usual = (economy: Economy) => {
    const amount = 3000 * economy.ppp;
    const step = 10 ** Math.floor(Math.log10(amount));
    return String(Math.round(amount / step) * step);
  };
  const [draft, setDraft] = useState(() => usual(home));
  const amount = Number(draft.replace(/[^\d.]/g, ""));

  const choose = (code: string) => {
    setHomeCode(code);
    const next = list.find((e) => e.code === code);
    if (next) setDraft(usual(next));
    try {
      localStorage.setItem(HOME_KEY, code);
    } catch {
      // As above.
    }
  };

  return (
    <section className="walk-section">
      <h2>What your money is worth in {there.name}</h2>
      <div className="converter">
        <label>
          <span>You live in</span>
          <select value={home.code} onChange={(e) => choose(e.target.value)}>
            {list.map((e) => (
              <option key={e.code} value={e.code}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Income a month, {home.currency}</span>
          <input
            type="text"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
      </div>
      {amount > 0 && home.code !== there.code && (
        <dl className="worth" aria-live="polite">
          <div>
            <dt>To live the same way in {there.name} you would need</dt>
            <dd className="worth-main">
              {money(sameLife(amount, home, there), there.currency)}
            </dd>
          </div>
          <div>
            <dt>Exchanged at the bank, your income is</dt>
            <dd>{money(exchanged(amount, home, there), there.currency)}</dd>
          </div>
        </dl>
      )}
      {home.code === there.code && (
        <p>That’s the same country. Choose another to compare.</p>
      )}
      <p className="fine">
        Purchasing power (PPP) for household spending,{" "}
        <a
          href="https://data.worldbank.org/indicator/PA.NUS.PRVT.PP"
          target="_blank"
          rel="noreferrer"
        >
          World Bank
        </a>{" "}
        {there.year}. It is a national average, and big cities cost more.{" "}
        <a
          href="https://www.exchangerate-api.com"
          target="_blank"
          rel="noreferrer"
        >
          Rates by Exchange Rate API
        </a>
        .
      </p>
    </section>
  );
}

export function MoneyPanel({ area, kind }: { area: AreaView; kind: WalkKind }) {
  const list = useQuery(api.walks.economies);
  const there = list?.find((e) => e.code === area.countryCode);
  const { rent } = area;
  return (
    <>
      {rent && rent !== "none" ? (
        <section className="walk-section">
          <h2>Rent</h2>
          <p className="walk-lead">{rent.summary}</p>
          <ul className="ask-sources" aria-label="Sources">
            {rent.sources.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.title}
                </a>
                <span>{source.publisher}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p>
          {rent === "none"
            ? "No clear rent figure turned up for this area. Ask for one under Ask."
            : kind === "move"
              ? "Looking up rents."
              : "Switch to “Moving here” to look up rents."}
        </p>
      )}
      {list && there && <Converter list={list} there={there} />}
      {there && there.code !== "US" && (
        <section className="walk-section">
          <h2>Price level</h2>
          <p>
            Everyday prices across {there.name} are about{" "}
            {Math.round(priceLevel(there) * 100)}% of those in the United
            States.
          </p>
        </section>
      )}
      {list && !there && (
        <p>There is no recent purchasing power figure for {area.country}.</p>
      )}
    </>
  );
}
