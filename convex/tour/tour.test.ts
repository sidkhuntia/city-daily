/** The rules that keep a walk true: distance, order, hours, and what is said. */
import { describe, expect, test } from "vitest";
import {
  exchanged,
  priceLevel,
  sameLife,
  walkPath,
  type Economy,
  type Nearby,
  type Spot,
} from "../../shared/walk";
import type { LngLat, SourceRef } from "../../shared/types";
import { zonedTime } from "../lib/time";
import { wayBack } from "./facts";
import { everyday, listed, spokenHours } from "./everyday";
import { metresBetween, shortestOrder, walkMinutes } from "./geo";
import { moveStops, plainText, readableHours, visitStops } from "./places";
import {
  closingLines,
  screen,
  standing,
  vouched,
  type WalkBrief,
} from "./script";
import { ordinaryDay } from "./survey";

const source: SourceRef = {
  title: "Map",
  url: "https://www.openstreetmap.org/node/1",
  publisher: "OpenStreetMap",
};
let next = 0;
const spot = (over: Partial<Spot>): Spot => ({
  key: `n${++next}`,
  name: "Somewhere",
  kind: "landmark",
  coordinates: [0, 0],
  what: "Museum",
  minutes: 5,
  source,
  ...over,
});
const empty: Nearby = {
  sights: [],
  food: [],
  groceries: [],
  services: [],
  stops: [],
  lines: [],
  counts: {
    restaurants: 0,
    cafes: 0,
    supermarkets: 0,
    otherGroceries: 0,
    pharmacies: 0,
    parks: 0,
  },
  areas: [],
};

describe("distance and order", () => {
  test("a kilometre is a kilometre, and about sixteen minutes on foot", () => {
    const a: LngLat = [0, 51.5];
    const b: LngLat = [0, 51.509];
    expect(metresBetween(a, b)).toBeCloseTo(1001, -1);
    expect(walkMinutes(a, b)).toBe(16);
  });

  test("stops are put in the shortest order", () => {
    const at = (x: number) => ({ coordinates: [x, 0] as LngLat });
    const order = shortestOrder([at(3), at(1), at(2)], [0, 0]);
    expect(order.map((p) => p.coordinates[0])).toEqual([1, 2, 3]);
  });
});

describe("opening hours", () => {
  test("map codes become words a person can read", () => {
    expect(readableHours("Mo-Sa 08:00-20:00; Su off")).toBe(
      "Mon-Sat 08:00-20:00, Sun closed",
    );
    expect(readableHours("24/7")).toBe("Open all day, every day");
  });

  test("simple hours are spoken and complicated ones are left out", () => {
    expect(spokenHours("Mon-Sat 08:00-20:30, Sun closed")).toBe(
      "It is open Monday to Saturday from 8 in the morning until 8:30 at night and closed on Sundays.",
    );
    expect(spokenHours("Mon-Sun 09:00-17:00")).toBe(
      "It is open every day from 9 in the morning until 5 in the afternoon.",
    );
    expect(spokenHours("Mon, Thu-Fri 15:00-20:00, Sat-Sun 11:00-18:00")).toBe(
      null,
    );
    expect(spokenHours("easter 08:00-14:00")).toBe(null);
  });
});

describe("choosing stops", () => {
  test("a visitor gets no more than two of the same kind", () => {
    const churches = [1, 2, 3, 4].map((n) =>
      spot({ name: `Church ${n}`, what: "Church" }),
    );
    const others = ["Castle", "Museum", "Tower"].map((what) =>
      spot({ name: `The ${what}`, what }),
    );
    const stops = visitStops(
      { ...empty, sights: [...churches, ...others] },
      () => true,
    );
    expect(stops.filter((s) => s.what === "Church")).toHaveLength(2);
    expect(stops).toHaveLength(5);
  });

  test("a mover gets one of each thing a week needs", () => {
    const stops = moveStops({
      ...empty,
      stops: [spot({ name: "Bank", kind: "station", what: "Metro station" })],
      groceries: [
        spot({ name: "Aldi", kind: "grocery", what: "Supermarket" }),
        spot({ name: "Lidl", kind: "grocery", what: "Supermarket" }),
        spot({ name: "Paul", kind: "grocery", what: "Bakery" }),
      ],
      services: [spot({ name: "Boots", kind: "pharmacy", what: "Pharmacy" })],
    });
    expect(stops.map((s) => s.name)).toEqual(["Bank", "Aldi", "Paul", "Boots"]);
  });
});

describe("what a mover hears", () => {
  const nearby: Nearby = {
    ...empty,
    lines: [
      { mode: "metro", name: "Central" },
      { mode: "bus", name: "7" },
      { mode: "bus", name: "23" },
    ],
    groceries: [
      spot({ name: "Aldi", what: "Supermarket", minutes: 3 }),
      spot({ name: "Lidl", what: "Supermarket", minutes: 6 }),
    ],
    counts: { ...empty.counts, supermarkets: 2 },
  };

  test("the station says where it goes and how long the commute is", () => {
    const said = everyday(
      spot({ kind: "station", what: "Metro station" }),
      nearby,
      {
        fromAirport: null,
        toCentre: { from: "Here", to: "Centre", minutes: 23, legs: [] },
      },
      "Berlin",
    );
    expect(said?.text).toContain("Central");
    expect(said?.text).toContain("2 bus routes");
    expect(said?.text).toContain("middle of Berlin is about 23 minutes away");
    expect(said?.sources[0].publisher).toBe("Transitous");
  });

  test("the supermarket names the one to try instead", () => {
    const shop = { ...nearby.groceries[0], kind: "grocery" as const };
    const said = everyday(shop, nearby, null, "Berlin");
    expect(said?.text).toContain("one of 2 supermarkets");
    expect(said?.text).toContain("try Lidl, 6 minutes");
  });

  test("names a listener cannot read are not offered", () => {
    const shop = spot({ kind: "pharmacy", what: "Pharmacy", name: "Boots" });
    const other = spot({ what: "Pharmacy", name: "あけぼの薬局" });
    const said = everyday(
      shop,
      { ...empty, services: [shop, other] },
      null,
      "Tokyo",
    );
    expect(said?.text).not.toContain("薬");
  });

  test("a place with a story is left to the writer", () => {
    expect(
      everyday(
        spot({ kind: "park", article: "Lalbagh" }),
        nearby,
        null,
        "Bengaluru",
      ),
    ).toBeNull();
    expect(everyday(spot({}), nearby, null, "Berlin")).toBeNull();
  });

  test("names are joined the way people say them", () => {
    expect(listed(["A"])).toBe("A");
    expect(listed(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("only what the source says is read out", () => {
  const brief: WalkBrief = {
    kind: "visit",
    area: "Alfama",
    city: "Lisbon",
    country: "Portugal",
    about: null,
    stops: [
      {
        name: "Lisbon Cathedral",
        what: "Cathedral",
        minutesFromLast: 0,
        text: "Gilbert of Hastings became bishop in 1147. The cathedral stands on the site of a mosque.",
        sources: [source],
      },
    ],
    residents: [],
  };
  const written = {
    opening: [],
    stops: [
      {
        stop: 1,
        sentences: [
          "Gilbert of Hastings became bishop in 1147.",
          "It was finished in 1520.",
          "Vasco Pereira hid gold in the crypt.",
          "It stands on the site of a mosque.",
        ],
      },
    ],
    residents: [],
  };

  test("an invented year or person is dropped before the checker", () => {
    expect(screen(written, brief).map((s) => s.text)).toEqual([
      "Gilbert of Hastings became bishop in 1147.",
      "It stands on the site of a mosque.",
    ]);
  });

  test("a sentence needs evidence that is really in the source", () => {
    const sentences = screen(written, brief);
    const [first, second] = sentences;
    const passed = vouched(
      {
        checks: [
          {
            id: first.id,
            evidence: "Gilbert of Hastings became bishop in 1147",
            supported: true,
          },
          {
            id: second.id,
            evidence: "scholars widely agree about this",
            supported: true,
          },
        ],
      },
      sentences,
      brief,
    );
    expect([...passed]).toEqual([first.id]);
  });

  test("a sentence that points back at a cut one goes too", () => {
    const all = [
      { stop: 1, id: "1.1", text: "Two brothers found a statue." },
      { stop: 1, id: "1.2", text: "The shrine honours those three men." },
      { stop: 1, id: "1.3", text: "Its festival is in May." },
    ];
    expect(standing(all, new Set(["1.2", "1.3"])).map((s) => s.id)).toEqual([
      "1.3",
    ]);
    expect(standing(all, new Set(["1.1", "1.2"])).map((s) => s.id)).toEqual([
      "1.1",
      "1.2",
    ]);
  });

  test("a stop does not open with someone the listener has not met", () => {
    const all = [{ stop: 1, id: "1.1", text: "She was arrested in 1943." }];
    expect(standing(all, new Set(["1.1"]))).toEqual([]);
  });

  test("the closing figures come from data", () => {
    const lines = closingLines({
      kind: "move",
      city: "Lisbon",
      country: "Portugal",
      distance: 2000,
      fromAirport: null,
      toCentre: null,
      rent: null,
      economy: {
        code: "PT",
        name: "Portugal",
        currency: "EUR",
        ppp: 0.5,
        rate: 0.8,
        year: "2025",
      },
    });
    expect(lines[0].text).toContain("about 63 percent");
  });
});

describe("money", () => {
  const india: Economy = {
    code: "IN",
    name: "India",
    currency: "INR",
    ppp: 25,
    rate: 90,
    year: "2025",
  };
  const portugal: Economy = {
    code: "PT",
    name: "Portugal",
    currency: "EUR",
    ppp: 0.5,
    rate: 0.9,
    year: "2025",
  };

  test("the same life costs less or more than the exchange rate says", () => {
    expect(sameLife(100_000, india, portugal)).toBe(2000);
    expect(exchanged(100_000, india, portugal)).toBe(1000);
    expect(priceLevel(india)).toBeCloseTo(0.278, 2);
  });
});

describe("dates and addresses", () => {
  test("commutes are planned for a working day at local time", () => {
    const on = (date: string) =>
      ordinaryDay("Europe/Lisbon", Date.parse(`${date}T15:00:00Z`));
    expect(on("2026-06-06")).toBe("2026-06-17");
    // Not the Wednesday between Christmas and New Year.
    expect(on("2026-12-19")).toBe("2027-01-06");
    expect(
      new Date(zonedTime("2026-12-28", 8.5, "Asia/Kolkata")).toISOString(),
    ).toBe("2026-12-28T03:00:00.000Z");
  });

  test("an area's address ends in its key", () => {
    expect(
      walkPath({ key: "w1", name: "São Bento", city: "Lisbon" }, "move"),
    ).toMatch(/^\/walk\/[a-z-]+-w1\/move$/);
  });
});

test("the way back to the airport is spelled out, ride by ride", () => {
  expect(
    wayBack({
      from: "Berlin Airport",
      to: "Kreuzberg",
      minutes: 50,
      legs: [
        { mode: "walk", to: "Flughafen", minutes: 11 },
        { mode: "train", line: "RB24", to: "Ostkreuz", minutes: 17 },
        { mode: "walk", to: "Ostkreuz", minutes: 2 },
        { mode: "metro", line: "U3", to: "Kottbusser Tor", minutes: 6 },
        { mode: "walk", minutes: 7 },
      ],
    }),
  ).toBe(
    "Going to Berlin Airport instead, take the metro U3 from Kottbusser Tor to Ostkreuz, then the train RB24 from Ostkreuz to Flughafen.",
  );
});

test("prices written as guidebook templates are kept", () => {
  expect(plainText("{{EUR|5}}, children 7–12 {{EUR|3}}")).toBe(
    "€5, children 7–12 €3",
  );
  expect(plainText("Open {{dead link|date=May}} daily")).toBe("Open daily");
});
