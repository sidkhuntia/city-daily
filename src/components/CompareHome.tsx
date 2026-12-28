import { useEffect, useState } from "react";
import type { WorldPlace } from "../lib/worldPlaces";
import { WorldSearch } from "./WorldSearch";
import { Neighbourhoods } from "./Neighbourhoods";
import { WorldComparison } from "./WorldComparison";
import "./world.css";

const bengaluru: WorldPlace = {
  key: "r7902476",
  name: "Bengaluru",
  city: "Bengaluru",
  country: "India",
  countryCode: "IN",
  where: "Karnataka, India",
  center: [77.590082, 12.9767936],
};
type Selection = WorldPlace | "sample" | null;

export function CompareHome() {
  const [chosen, setChosen] = useState<Selection>(
    () =>
      (history.state as { comparison?: Selection } | null)?.comparison ?? null,
  );
  const choose = (city: Selection) => {
    setChosen(city);
    history.replaceState(
      { ...(history.state as object), comparison: city },
      "",
      location.pathname + location.search,
    );
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    document.title = chosen
      ? `Living in ${chosen === "sample" ? "Edinburgh" : chosen.name} | City Daily`
      : "City Daily | Compare neighbourhoods worldwide";
  }, [chosen]);
  return (
    <div id="cities">
      <section className="world-start" data-selected={Boolean(chosen)}>
        {!chosen ? (
          <div>
            <h2>Where could you live?</h2>
            <p>
              Compare neighbourhoods by rent, walking time and the places you’d
              use every day.
            </p>
          </div>
        ) : (
          <button
            type="button"
            className="text-button"
            onClick={() => choose(null)}
          >
            ← All cities
          </button>
        )}
        <WorldSearch
          kind="city"
          label={chosen ? "Change city" : "Find a city"}
          placeholder={
            chosen ? "Search cities" : "Try Tokyo, Nairobi or São Paulo"
          }
          choose={choose}
        />
      </section>
      {chosen === "sample" ? (
        <Neighbourhoods />
      ) : chosen ? (
        <WorldComparison key={chosen.key} city={chosen} />
      ) : (
        <>
          <div className="city-examples">
            <button type="button" onClick={() => choose(bengaluru)}>
              <img src="/media/bengaluru/blr-hero-800.webp" alt="" />
              <span>
                <strong>Bengaluru</strong>
                <span>India</span>
              </span>
              <p>
                Choose a destination and compare the walk from nearby areas.
              </p>
            </button>
            <button type="button" onClick={() => choose("sample")}>
              <img src="/media/edinburgh/ed-hero-800.webp" alt="" />
              <span>
                <strong>Edinburgh</strong>
                <span>Scotland</span>
              </span>
              <p>
                Try a worked example with five neighbourhoods and published rent
                figures.
              </p>
            </button>
          </div>
          <p className="fine city-credits">
            Bengaluru by{" "}
            <a href="https://commons.wikimedia.org/wiki/File:Vidhana_Soudha,_14_February_2022.jpg">
              Wilhelm Tell DCCXLVI
            </a>{" "}
            (CC0) · Edinburgh by{" "}
            <a href="https://commons.wikimedia.org/wiki/File:City_of_Edinburgh_-_Dugald_Stewart_Monument_-_2026-09-18_12-47-50_001.jpg">
              Tilman2007
            </a>{" "}
            (
            <a href="https://creativecommons.org/licenses/by-sa/4.0/">
              CC BY-SA 4.0
            </a>
            )
          </p>
        </>
      )}
    </div>
  );
}
