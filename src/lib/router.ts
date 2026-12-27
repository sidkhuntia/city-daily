import { useSyncExternalStore } from "react";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function navigate(path: string) {
  window.history.pushState(
    { fromApp: true },
    "",
    path + window.location.search,
  );
  window.scrollTo(0, 0);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** The same screen seen another way: Back should not step through these. */
export function replacePath(path: string) {
  window.history.replaceState(
    window.history.state,
    "",
    path + window.location.search,
  );
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Uses the back stack when we put the city there, so Back stays predictable. */
export function goHome() {
  const state = window.history.state as { fromApp?: boolean } | null;
  if (state?.fromApp) window.history.back();
  else navigate("/");
}
