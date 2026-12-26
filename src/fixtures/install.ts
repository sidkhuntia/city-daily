import { setFixtures } from "../lib/data";
import { fixtureSource } from "./data";

/** `?fixtures=1&cities=1..6` in the dev server only. */
export function install() {
  const count = Number(
    new URLSearchParams(window.location.search).get("cities") ?? 2,
  );
  setFixtures(fixtureSource(count));
}
