/** Pin markers: real buttons with a small drawn icon per kind. */
import type { Pin, PinKind } from "../../shared/types";

/** 24x24 line drawings. */
const ICONS: Record<PinKind, string> = {
  station:
    '<rect x="5.5" y="3.5" width="13" height="13.5" rx="3.5"/><path d="M5.5 10.5h13M8.5 20.5l2-3.5M15.5 20.5l-2-3.5M9 13.8h.01M15 13.8h.01"/>',
  neighbourhood:
    '<path d="M3.5 20.5v-8l5-4 5 4v8zM13.5 20.5h7V6.5l-4-3-4 3v3.6M7.5 20.5v-4h2v4"/>',
  food: '<path d="M7 3.5v17M4.5 3.5v5a2.5 2.5 0 0 0 5 0v-5M17.5 20.5v-17c-2.2 1.2-3.5 4-3.5 7.5v2.500h3.5"/>',
  event:
    '<rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M4 10.5h16M8.500 3.500v4M15.5 3.500v4M9 15.500h6"/>',
  news: '<path d="M4 10v4h3l8 4.500v-13L7 10zM8 14v5.500h3v-4M18.500 9.500a4 4 0 0 1 0 5"/>',
  landmark:
    '<path d="M3.500 8.500 12 3.500l8.500 5zM6 11.500v6M10 11.500v6M14 11.500v6M18 11.500v6M3.500 20.500h17"/>',
  grocery:
    '<path d="M3.500 9.500h17l-1.600 9.200a1.800 1.800 0 0 1-1.800 1.500H6.900a1.800 1.800 0 0 1-1.800-1.500zM8 9.500l3-6M16 9.500l-3-6M9.500 13v3.800M14.500 13v3.800"/>',
  cafe: '<path d="M4.500 9.500h12v5.500a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM16.500 11h1.500a2.500 2.500 0 0 1 0 5h-1.800M8.500 3.500v2.500M12.500 3.500v2.500"/>',
  pharmacy: '<path d="M9 3.500h6V9h5.500v6H15v5.500H9V15H3.500V9H9z"/>',
  park: '<path d="M12 3.500 6 11h3l-4 5.500h14L15 11h3zM12 16.500v4.500"/>',
};

const KIND_NAMES: Record<PinKind, string> = {
  station: "station",
  neighbourhood: "neighbourhood",
  food: "food",
  event: "event",
  news: "news",
  landmark: "landmark",
  grocery: "food shop",
  cafe: "café",
  pharmacy: "health",
  park: "park",
};

export function createPinElement(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "citymap-pin";
  const dot = document.createElement("span");
  dot.className = "citymap-pin-dot";
  const label = document.createElement("span");
  label.className = "citymap-pin-label";
  label.setAttribute("aria-hidden", "true");
  button.append(dot, label);
  return button;
}

export function updatePinElement(
  button: HTMLElement,
  pin: Pin,
  state: { current: boolean; selected: boolean; dimmed: boolean },
) {
  const [dot, label] = button.children as unknown as HTMLElement[];
  if (button.dataset.kind !== pin.kind) {
    button.dataset.kind = pin.kind;
    dot.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[pin.kind]}</svg>`;
  }
  if (label.textContent !== pin.name) label.textContent = pin.name;
  button.setAttribute("aria-label", `${pin.name}, ${KIND_NAMES[pin.kind]}`);
  // MapLibre owns this element's classes, so state lives in data attributes.
  button.dataset.current = String(state.current);
  button.dataset.dimmed = String(state.dimmed);
  button.setAttribute("aria-pressed", String(state.selected));
  if (state.current) button.setAttribute("aria-current", "location");
  else button.removeAttribute("aria-current");
}
