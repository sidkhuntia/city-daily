/**
 * What a mover hears at the shop, the station and the park. These lines hold
 * nothing but map data, so code writes them and no model can embroider them.
 */
import type { SourceRef } from "../../shared/types";
import type { Arrival, Nearby, Spot } from "../../shared/walk";
import { legible } from "./places";

export const TRANSIT_SOURCE: SourceRef = {
  title: "Public transport routes",
  url: "https://transitous.org/sources/",
  publisher: "Transitous",
};

const DAY_NAMES: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};

function clock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  if (h % 24 === 0 && m === 0) return "midnight";
  if (h === 12 && m === 0) return "noon";
  const hour = h % 12 || 12;
  const part = h < 12 || h >= 24 ? "in the morning" : h < 18 ? "" : "at night";
  const digits = m === 0 ? `${hour}` : `${hour}:${String(m).padStart(2, "0")}`;
  return `${digits}${part ? ` ${part}` : " in the afternoon"}`;
}

/** Simple opening hours as speech; null when a listener would get lost. */
export function spokenHours(hours: string | undefined): string | null {
  if (!hours) return null;
  if (hours === "Open all day, every day") return "It never closes.";
  const parts = hours.split(", ");
  if (parts.length > 2) return null;
  const said: string[] = [];
  let shut = "";
  for (const part of parts) {
    const closed = /^(\w{3}) closed$/.exec(part);
    if (closed && DAY_NAMES[closed[1]]) {
      shut = ` and closed on ${DAY_NAMES[closed[1]]}s`;
      continue;
    }
    const match =
      /^(?:(\w{3})(?:[-–](\w{3}))? )?(\d\d:\d\d)[-–](\d\d:\d\d)$/.exec(part);
    if (!match) return null;
    const [, from, to, open, close] = match;
    if ((from && !DAY_NAMES[from]) || (to && !DAY_NAMES[to])) return null;
    const days =
      !from || (from === "Mon" && to === "Sun")
        ? "every day"
        : to
          ? `${DAY_NAMES[from]} ${from === "Sat" && to === "Sun" ? "and" : "to"} ${DAY_NAMES[to]}`
          : `on ${DAY_NAMES[from]}s`;
    said.push(`${days} from ${clock(open)} until ${clock(close)}`);
  }
  if (said.length === 0) return null;
  return `It is open ${said.join(", and ")}${shut}.`;
}

export const listed = (names: string[]) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const walkOf = (minutes: number) =>
  `${minutes} minute${minutes === 1 ? "" : "s"}`;

/** Others of the same kind, for when this one is shut. */
function others(
  spot: Spot,
  list: Spot[],
  most: number,
  say = "If not here, try",
): string {
  const names = list
    .filter((o) => o.what === spot.what && o.name !== spot.name)
    .filter((o, i, all) => all.findIndex((x) => x.name === o.name) === i)
    .filter((o) => o.name.length <= 36 && legible(o.name))
    .slice(0, most)
    .map((o) => `${o.name}, ${walkOf(o.minutes)} from the middle of the area`);
  return names.length > 0 ? `${say} ${names.join(", or ")}.` : "";
}

const REACH = "within about a fifteen-minute walk";

function station(
  spot: Spot,
  nearby: Nearby,
  arrival: Arrival | null,
  city: string,
): string[] {
  const of = (mode: string) =>
    nearby.lines.filter((l) => l.mode === mode).map((l) => l.name);
  const lines: string[] = [];
  const metro = of("metro");
  const trams = of("tram");
  const buses = of("bus");
  if (metro.length > 0) {
    lines.push(
      `The ${metro.length === 1 ? "metro line" : "metro lines"} you can walk to from this area: ${listed(metro.slice(0, 5))}.`,
    );
  }
  if (trams.length > 0) {
    lines.push(
      `By tram: ${trams.length === 1 ? "route" : "routes"} ${listed(trams.slice(0, 5))}.`,
    );
  }
  if (buses.length > 0) {
    lines.push(
      buses.length === 1
        ? `One bus route stops nearby, the ${buses[0]}.`
        : `${metro.length + trams.length > 0 ? "And" : "There are"} ${buses.length} bus routes ${metro.length + trams.length > 0 ? "stop nearby" : "nearby"}, including the ${listed(buses.slice(0, 2))}.`,
    );
  }
  const centre = arrival?.toCentre;
  if (centre) {
    lines.push(
      `On a weekday morning, the middle of ${city} is about ${walkOf(centre.minutes)} away, door to door.`,
    );
  }
  const next = nearby.stops.find(
    (s) => s.name !== spot.name && s.what === spot.what && legible(s.name),
  );
  if (lines.length < 3 && next) {
    lines.push(
      `The next nearest stop is ${next.name}, ${walkOf(next.minutes)} from the middle of the area.`,
    );
  }
  return lines;
}

/** A mover's stop in plain facts, or null when the place has its own story. */
export function everyday(
  spot: Spot,
  nearby: Nearby,
  arrival: Arrival | null,
  city: string,
): { text: string; sources: SourceRef[] } | null {
  if (spot.kind === "park" && spot.article) return null;
  const { counts } = nearby;
  const sources: SourceRef[] = [];
  const hours = spokenHours(spot.hours) ?? "";
  const lines = ((): string[] | null => {
    switch (spot.kind) {
      case "station":
        if (arrival?.toCentre) sources.push(TRANSIT_SOURCE);
        return station(spot, nearby, arrival, city);
      case "grocery":
        if (spot.what === "Supermarket") {
          return [
            hours,
            counts.supermarkets > 1
              ? `It is one of ${counts.supermarkets} supermarkets ${REACH}.`
              : `It is the only supermarket ${REACH}, so this is your weekly shop.`,
            others(spot, nearby.groceries, 2),
          ];
        }
        return [
          hours,
          counts.otherGroceries > 1
            ? `For bread, fruit and forgotten milk there are ${counts.otherGroceries} smaller food shops ${REACH}.`
            : "",
          spot.what === "Convenience shop" && counts.supermarkets === 0
            ? `There is no supermarket ${REACH}.`
            : "",
        ];
      case "pharmacy":
        return [
          hours,
          counts.pharmacies > 1
            ? `It is one of ${counts.pharmacies} pharmacies ${REACH}.`
            : `It is the only pharmacy ${REACH}.`,
          others(spot, nearby.services, 1),
        ];
      case "cafe": {
        const praised = nearby.food
          .filter((s) => s.note && s.kind !== "cafe")
          .slice(0, 2);
        if (praised.length > 0) sources.push(praised[0].source);
        return [
          hours,
          `Around it are ${counts.cafes} cafés and ${counts.restaurants} restaurants ${REACH}.`,
          praised.length > 0
            ? `The travellers’ guide Wikivoyage picks out ${listed(praised.map((s) => s.name))}.`
            : "",
        ];
      }
      case "park":
        return [
          hours,
          counts.parks > 1
            ? `It is one of ${counts.parks} parks ${REACH}.`
            : `It is the only park ${REACH}.`,
          others(spot, nearby.services, 1, "Another is"),
        ];
      default:
        return null;
    }
  })();
  const text = lines?.filter(Boolean).join(" ");
  return text ? { text, sources } : null;
}
