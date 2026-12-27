/** How to arrive, how to commute, and what stops nearby. */
import type { AreaView, Journey, Nearby } from "../../../shared/walk";
import { SpotList } from "./Spots";

const MODES = {
  metro: "Metro",
  train: "Train",
  tram: "Tram",
  bus: "Bus",
  ferry: "Ferry",
  walk: "Walk",
  other: "Ride",
} as const;

function JourneyCard({ title, journey }: { title: string; journey: Journey }) {
  return (
    <section className="walk-section">
      <h2>{title}</h2>
      <p className="walk-lead">
        About {journey.minutes} minutes on a weekday morning.
      </p>
      <ol className="legs">
        {journey.legs.map((leg, i) => {
          // Walking to where the last ride ended is changing platforms.
          const change =
            leg.mode === "walk" && i > 0 && leg.to === journey.legs[i - 1].to;
          const to = leg.to ?? journey.to;
          return (
            <li key={i}>
              <span className="leg-mode">
                {change ? "Change" : MODES[leg.mode]}
                {leg.line && ` ${leg.line}`}
              </span>
              <span className="leg-to">
                {change ? "at" : "to"} {to}
              </span>
              <span className="leg-time">{leg.minutes} min</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Lines({ nearby }: { nearby: Nearby }) {
  const modes = (["metro", "train", "tram", "ferry", "bus"] as const).filter(
    (mode) => nearby.lines.some((l) => l.mode === mode),
  );
  if (modes.length === 0) return null;
  return (
    <section className="walk-section">
      <h2>Lines that stop here</h2>
      <dl className="lines">
        {modes.map((mode) => (
          <div key={mode}>
            <dt>{MODES[mode]}</dt>
            <dd>
              {nearby.lines
                .filter((l) => l.mode === mode)
                .map((l) => l.name)
                .join(", ")}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function TransitPanel({
  area,
  nearby,
  selected,
  onSelect,
}: {
  area: AreaView;
  nearby: Nearby;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const { arrival } = area;
  return (
    <>
      {arrival === null && (
        <p className="ask-progress" role="status">
          <span className="ask-pulse" aria-hidden="true" />
          Planning the journeys
        </p>
      )}
      {arrival?.fromAirport && (
        <JourneyCard
          title={`From ${arrival.fromAirport.from}`}
          journey={arrival.fromAirport}
        />
      )}
      {arrival?.toCentre && (
        <JourneyCard
          title={`To ${arrival.toCentre.to}`}
          journey={arrival.toCentre}
        />
      )}
      <Lines nearby={nearby} />
      {nearby.stops.length > 0 && (
        <section className="walk-section">
          <h2>Nearest stops</h2>
          <SpotList
            spots={nearby.stops}
            selected={selected}
            onSelect={onSelect}
          />
        </section>
      )}
      <p className="fine">
        Journeys by{" "}
        <a
          href="https://transitous.org/sources/"
          target="_blank"
          rel="noreferrer"
        >
          Transitous
        </a>
        , from published timetables. Check before you travel.
      </p>
    </>
  );
}
