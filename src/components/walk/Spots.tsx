/** Lists of real places: what each is, how far, when it opens. */
import type { Nearby, Spot } from "../../../shared/walk";
import { minutesText } from "../../lib/walk";
import { Photo } from "../Photo";

interface ListProps {
  spots: Spot[];
  selected: string | null;
  onSelect: (key: string) => void;
}

export function SpotList({ spots, selected, onSelect }: ListProps) {
  return (
    <ul className="spots">
      {spots.map((spot) => (
        <li key={spot.key} data-selected={selected === spot.key || undefined}>
          <button
            type="button"
            className="spot"
            aria-pressed={selected === spot.key}
            onClick={() => onSelect(spot.key)}
          >
            {spot.media && (
              <span className="spot-photo">
                <Photo asset={spot.media} small alt="" />
              </span>
            )}
            <span className="spot-text">
              <span className="spot-name">{spot.name}</span>
              <span className="fine">
                {spot.what}, {minutesText(spot.minutes)}
                {spot.price && `, ${spot.price}`}
              </span>
              {spot.hours && <span className="fine">{spot.hours}</span>}
              {spot.note && <span className="spot-note">{spot.note}</span>}
            </span>
          </button>
          {(spot.note || spot.website || spot.media) && (
            <p className="spot-links fine">
              {spot.website && (
                <a href={spot.website} target="_blank" rel="noreferrer">
                  Website<span className="sr-only"> of {spot.name}</span>
                </a>
              )}
              <a href={spot.source.url} target="_blank" rel="noreferrer">
                {spot.source.publisher}
                <span className="sr-only"> on {spot.name}</span>
              </a>
              {spot.media && (
                <a href={spot.media.sourceUrl} target="_blank" rel="noreferrer">
                  Photo: {spot.media.author}, {spot.media.license}
                </a>
              )}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

type Props = Omit<ListProps, "spots"> & { nearby: Nearby };

function Section({ title, spots, ...rest }: ListProps & { title: string }) {
  if (spots.length === 0) return null;
  return (
    <section className="walk-section">
      <h2>{title}</h2>
      <SpotList spots={spots} {...rest} />
    </section>
  );
}

const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

export function SeePanel({ nearby, ...rest }: Props) {
  if (nearby.sights.length === 0) {
    return (
      <p>
        No well-known sights are mapped within a walk of here. Try a nearby
        area, or ask a question.
      </p>
    );
  }
  return <SpotList spots={nearby.sights} {...rest} />;
}

export function EatPanel({ nearby, ...rest }: Props) {
  const picked = nearby.food.filter((s) => s.note);
  const close = nearby.food.filter((s) => !s.note);
  const { restaurants, cafes } = nearby.counts;
  return (
    <>
      <p className="walk-lead">
        {count(restaurants, "restaurant")} and {count(cafes, "café")} within
        about 15 minutes on foot.
      </p>
      <Section title="Picked by travel writers" spots={picked} {...rest} />
      <Section
        title={picked.length > 0 ? "Closest to the middle" : "Closest first"}
        spots={close}
        {...rest}
      />
    </>
  );
}

export function GroceriesPanel({ nearby, ...rest }: Props) {
  const { supermarkets, otherGroceries, pharmacies } = nearby.counts;
  const what = (...kinds: string[]) =>
    nearby.groceries.filter((s) => kinds.includes(s.what));
  return (
    <>
      <p className="walk-lead">
        {count(supermarkets, "supermarket")},{" "}
        {count(otherGroceries, "smaller food shop")} and{" "}
        {count(pharmacies, "pharmacy", "pharmacies")} within about 15 minutes on
        foot.
      </p>
      <Section title="Supermarkets" spots={what("Supermarket")} {...rest} />
      <Section title="Markets" spots={what("Market")} {...rest} />
      <Section
        title="Greengrocers and bakeries"
        spots={what("Greengrocer", "Bakery")}
        {...rest}
      />
      <Section
        title="Convenience shops"
        spots={what("Convenience shop")}
        {...rest}
      />
      <Section
        title="Health, parks and libraries"
        spots={nearby.services}
        {...rest}
      />
    </>
  );
}
