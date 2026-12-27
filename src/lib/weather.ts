import { useEffect, useState } from "react";
import type { City, Weather } from "../../shared/types";
import { forecastUrl, parseForecast } from "../../convex/lib/weather";
export type WeatherIcon =
  "sun" | "partly" | "cloud" | "fog" | "rain" | "snow" | "storm";

/** WMO weather interpretation codes. */
export function describeWeather(code: number): {
  label: string;
  icon: WeatherIcon;
} {
  if (code === 0) return { label: "Clear", icon: "sun" };
  if (code === 1) return { label: "Mostly clear", icon: "sun" };
  if (code === 2) return { label: "Partly cloudy", icon: "partly" };
  if (code === 3) return { label: "Overcast", icon: "cloud" };
  if (code === 45 || code === 48) return { label: "Fog", icon: "fog" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: "rain" };
  if (code === 61) return { label: "Light rain", icon: "rain" };
  if (code === 65) return { label: "Heavy rain", icon: "rain" };
  if (code >= 62 && code <= 67) return { label: "Rain", icon: "rain" };
  if (code >= 71 && code <= 77) return { label: "Snow", icon: "snow" };
  if (code >= 80 && code <= 82) return { label: "Showers", icon: "rain" };
  if (code === 85 || code === 86)
    return { label: "Snow showers", icon: "snow" };
  if (code >= 95) return { label: "Thunderstorms", icon: "storm" };
  return { label: "Changeable", icon: "cloud" };
}

const asked = new Map<string, Promise<Weather | null>>();

type WeatherPlace = Pick<City, "slug" | "center" | "timezone">;

function askForecast(city: WeatherPlace): Promise<Weather | null> {
  let answer = asked.get(city.slug);
  if (!answer) {
    answer = fetch(forecastUrl(city.center, city.timezone))
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => body && parseForecast(body, new Date().toISOString()))
      .catch(() => null);
    asked.set(city.slug, answer);
  }
  return answer;
}

/**
 * The server's reading, or one asked for from the browser when there is none:
 * the forecast service often throttles shared server addresses. Only the city's
 * coordinates are sent.
 */
export function useWeather(
  city: WeatherPlace | undefined,
  stored: Weather | null | undefined,
): Weather | null {
  const [asked, setAsked] = useState<{ slug: string; weather: Weather } | null>(
    null,
  );
  const missing = city !== undefined && stored === null;
  useEffect(() => {
    if (!missing) return;
    let live = true;
    void askForecast(city).then((weather) => {
      if (live && weather) setAsked({ slug: city.slug, weather });
    });
    return () => {
      live = false;
    };
  }, [missing, city]);
  return stored ?? (asked && asked.slug === city?.slug ? asked.weather : null);
}
