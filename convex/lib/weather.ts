/** Open-Meteo (no key). The spoken weather line is built from data, not a model. */
import type { SourceRef, Weather } from "../../shared/types";

export const WEATHER_SOURCE: SourceRef = {
  title: "Weather forecast",
  url: "https://open-meteo.com/",
  publisher: "Open-Meteo",
};

export function forecastUrl([lng, lat]: number[], timezone: string): string {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    timezone,
    forecast_days: "3",
    current: "temperature_2m,weather_code",
    daily:
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

interface Forecast {
  current?: { temperature_2m?: number; weather_code?: number };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: (number | null)[];
  };
}

export function parseForecast(body: unknown, retrievedAt: string): Weather {
  const { current, daily } = body as Forecast;
  const days = (daily?.time ?? []).map((date, i) => ({
    date,
    code: daily?.weather_code?.[i] ?? 0,
    highC: Math.round(daily?.temperature_2m_max?.[i] ?? Number.NaN),
    lowC: Math.round(daily?.temperature_2m_min?.[i] ?? Number.NaN),
    precipitationChance: daily?.precipitation_probability_max?.[i] ?? 0,
  }));
  const today = days[0];
  if (
    current?.temperature_2m === undefined ||
    !today ||
    Number.isNaN(today.highC) ||
    Number.isNaN(today.lowC)
  ) {
    throw new Error("Open-Meteo response is missing the forecast");
  }
  return {
    temperatureC: Math.round(current.temperature_2m),
    code: current.weather_code ?? today.code,
    highC: today.highC,
    lowC: today.lowC,
    precipitationChance: today.precipitationChance,
    retrievedAt,
    days,
  };
}

/** WMO weather codes grouped into words a person would use. */
function sky(code: number): string {
  if (code === 0) return "clear skies";
  if (code <= 2) return "some sunshine";
  if (code === 3) return "cloud";
  if (code <= 48) return "fog";
  if (code <= 57) return "drizzle";
  if (code <= 67) return "rain";
  if (code <= 77) return "snow";
  if (code <= 82) return "showers";
  if (code <= 86) return "snow showers";
  return "thunderstorms";
}

export function weatherLine(day: {
  code: number;
  highC: number;
  lowC: number;
  precipitationChance: number;
}): string {
  const wet =
    day.precipitationChance >= 70
      ? "Rain or snow is very likely."
      : day.precipitationChance >= 30
        ? "It may rain or snow."
        : "It should stay dry.";
  return `Expect ${sky(day.code)}, a high of ${day.highC} degrees and a low of ${day.lowC}. ${wet}`;
}
