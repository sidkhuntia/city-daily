import { describe, expect, test } from "vitest";
import {
  parsePublished,
  cleanMarkdown,
  noticeLinks,
} from "../sources/documents";
import { extractFacts, ungroundedFacts } from "./grounding";
import { sentryEnvelope } from "./sentry";
import { addDays, localDate, localHour, spokenDate } from "./time";
import { normalizeUrl } from "./urls";
import { parseForecast, weatherLine, WEATHER_SOURCE } from "./weather";
import { resolveScript } from "./script";

describe("city-local dates", () => {
  const at = Date.parse("2026-12-31T23:30:00Z");

  test("differ by timezone", () => {
    expect(localDate("Europe/London", at)).toBe("2026-12-31");
    expect(localDate("Asia/Kolkata", at)).toBe("2027-01-01");
    expect(localDate("America/New_York", at)).toBe("2026-12-31");
    expect(localHour("Asia/Kolkata", at)).toBe(5);
    expect(localHour("Europe/London", at + 30 * 60 * 1000)).toBe(0);
  });

  test("follow summer time", () => {
    const summer = Date.parse("2026-06-30T23:30:00Z");
    expect(localDate("Europe/London", summer)).toBe("2026-07-01");
    expect(localHour("Europe/London", summer)).toBe(0);
  });

  test("are spoken as weekday and ordinal", () => {
    expect(spokenDate("2026-12-29")).toBe("Tuesday the 29th");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("grounding", () => {
  const corpus = {
    texts: ["Trams terminate at 18:00. Around 40,000 people are expected."],
    dates: ["2026-12-29"],
  };

  test("accepts facts the sources contain", () => {
    for (const line of [
      "From six on Tuesday the 29th of December, trams stop early.",
      "Forty thousand people are expected.",
      "Trams may stop early.",
    ]) {
      expect(ungroundedFacts(line, corpus)).toEqual([]);
    }
  });

  test("flags numbers, weekdays and months that they do not", () => {
    expect(ungroundedFacts("Trams stop on Friday at 7.", corpus)).toEqual([
      "n:7",
      "weekday:friday",
    ]);
    expect(ungroundedFacts("It runs in May.", corpus)).toEqual(["month:may"]);
    expect(ungroundedFacts("Twenty-five stalls open.", corpus)).toEqual([
      "n:25",
    ]);
  });

  test("reads ordinals and ignores everyday words", () => {
    expect([...extractFacts("the twenty-ninth")]).toEqual(["n:29"]);
    expect([...extractFacts("one of the first things to march past")]).toEqual(
      [],
    );
  });
});

describe("notice links", () => {
  test("follows notices under the index, best match first", () => {
    const markdown = [
      "[a](https://a.example/news/summer-recipes)",
      "[b](https://a.example/news/festival-dates)",
      "[c](https://a.example/news/hogmanay-travel-and-trams)",
      "[d](https://elsewhere.example/news/tram-closure)",
      "[e](https://a.example/about/travel)",
      "![f](https://a.example/news/tram.jpg)",
    ].join("\n");
    expect(noticeLinks(markdown, "https://a.example/news", 5)).toEqual([
      "https://a.example/news/hogmanay-travel-and-trams",
      "https://a.example/news/festival-dates",
    ]);
  });
});

describe("weather lines", () => {
  test("cite the forecast, so validation does not ask a story for them", () => {
    const { lines } = resolveScript(
      [
        {
          chapter: "today",
          speaker: "host",
          text: "A high of 10.",
          weather: true,
        },
      ],
      { cards: [], pins: [], media: [], routes: [], clips: [], stories: [] },
    );
    expect(lines[0].sources).toEqual([WEATHER_SOURCE]);
    expect(lines[0]).not.toHaveProperty("weather");
  });
});

describe("parsing", () => {
  test("publication dates from search results and pages", () => {
    const now = Date.parse("2026-12-27T12:00:00Z");
    expect(parsePublished("3 days ago", now)).toBe("2026-12-24");
    expect(parsePublished("an hour ago", now)).toBe("2026-12-27");
    expect(parsePublished("12 Dec 2026", now)).toBe("2026-12-12");
    expect(parsePublished("2026-12-20T08:00:00Z", now)).toBe("2026-12-20");
    expect(parsePublished("recently", now)).toBeUndefined();
  });

  test("markdown keeps words and drops link targets", () => {
    expect(
      cleanMarkdown("![x](a.png)\n[Trams](https://a.example) change"),
    ).toBe("Trams change");
  });

  test("tracking parameters do not make a new URL", () => {
    expect(normalizeUrl("https://www.a.example/x/?utm_source=y#top")).toBe(
      normalizeUrl("https://a.example/x"),
    );
  });

  test("Open-Meteo forecast and its spoken line", () => {
    const weather = parseForecast(
      {
        current: { temperature_2m: 4.4, weather_code: 3 },
        daily: {
          time: ["2026-12-28"],
          weather_code: [61],
          temperature_2m_max: [6.6],
          temperature_2m_min: [1.2],
          precipitation_probability_max: [70],
        },
      },
      "2026-12-28T06:00:00Z",
    );
    expect(weather).toMatchObject({ temperatureC: 4, highC: 7, lowC: 1 });
    expect(weatherLine(weather.days[0])).toBe(
      "Expect rain, a high of 7 degrees and a low of 1. Rain or snow is very likely.",
    );
    expect(() => parseForecast({}, "now")).toThrow("missing the forecast");
  });

  test("Sentry envelope", () => {
    const { url, headers, body } = sentryEnvelope(
      "https://key@o1.ingest.sentry.io/42",
      { message: "boom", tags: { city: "x" } },
      "id",
      "2026-12-28T00:00:00Z",
    );
    expect(url).toBe("https://o1.ingest.sentry.io/api/42/envelope/");
    expect(headers["X-Sentry-Auth"]).toContain("sentry_key=key");
    expect(body.split("\n")).toHaveLength(3);
  });
});
