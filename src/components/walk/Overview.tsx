import type { AreaView, Nearby, WalkKind } from "../../../shared/walk";
import { overviewSpots } from "../../lib/overview";
import { SpotList } from "./Spots";

export function Overview({
  area,
  nearby,
  kind,
  selected,
  onSelect,
  choose,
}: {
  area: AreaView;
  nearby: Nearby;
  kind: WalkKind;
  selected: string | null;
  onSelect: (key: string) => void;
  choose: (tab: "money" | "transit" | "ask") => void;
}) {
  const moving = kind === "move";
  const places = overviewSpots(nearby, kind);
  const journey = moving ? area.arrival?.toCentre : area.arrival?.fromAirport;
  return (
    <>
      <section className="walk-section">
        <h2>{moving ? "Everyday life" : "A first visit"}</h2>
        {journey ? (
          <>
            <p className="walk-lead">
              {moving
                ? `From here to ${journey.to}`
                : `From ${journey.from} to here`}{" "}
              takes about {journey.minutes} minutes on a weekday morning.
            </p>
            <button
              type="button"
              className="text-button"
              onClick={() => choose("transit")}
            >
              See the timetable estimate
            </button>
          </>
        ) : (
          <p>
            {moving
              ? "Check the trip to your workplace at the time you’d usually leave."
              : "Check the opening hours for the day you plan to visit."}
          </p>
        )}
      </section>
      {moving && area.rent && area.rent !== "none" && (
        <section className="walk-section">
          <h2>Rent in context</h2>
          <p>{area.rent.summary}</p>
          <button
            type="button"
            className="text-button"
            onClick={() => choose("money")}
          >
            Check rent sources and prices
          </button>
        </section>
      )}
      <section className="walk-section">
        <h2>{moving ? "Daily stops" : "Places to explore"}</h2>
        {places.length > 0 ? (
          <>
            <p className="fine">
              Approximate times from the area centre, based on straight-line
              distance. Streets and crossings may add time.
            </p>
            <SpotList spots={places} selected={selected} onSelect={onSelect} />
          </>
        ) : (
          <p>We couldn’t verify enough nearby places for this area.</p>
        )}
      </section>
      <section className="walk-section">
        <h2>{moving ? "Before you move" : "Before you go"}</h2>
        <p>
          {moving
            ? "Check late services, street noise and which bills are included in the rent."
            : "Check local closures, admission prices and your route home."}
        </p>
        <button
          type="button"
          className="text-button"
          onClick={() => choose("ask")}
        >
          Ask about {area.name}
        </button>
      </section>
    </>
  );
}
