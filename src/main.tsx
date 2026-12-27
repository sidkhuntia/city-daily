import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "@fontsource-variable/newsreader/standard.css";
import "@fontsource-variable/newsreader/standard-italic.css";
import "./index.css";
import App from "./App.tsx";
import { FIXTURES } from "./lib/fixturesFlag";

// A code file that failed to load (a deploy in progress, a dropped connection)
// stays failed until the page is loaded again. Once, so it cannot loop.
addEventListener("vite:preloadError", () => {
  const last = Number(sessionStorage.getItem("reloadedAt"));
  if (Date.now() - last < 30_000) return;
  sessionStorage.setItem("reloadedAt", String(Date.now()));
  location.reload();
});

async function start() {
  if (import.meta.env.DEV && FIXTURES) {
    (await import("./fixtures/install")).install();
  }
  const convex = new ConvexReactClient(
    import.meta.env.VITE_CONVEX_URL as string,
  );
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ConvexProvider client={convex}>
        <App />
      </ConvexProvider>
    </StrictMode>,
  );
}

void start();
