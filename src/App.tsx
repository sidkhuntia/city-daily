import { lazy, Suspense, useEffect } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { usePath } from "./lib/router";
import { player } from "./player/player";
import { HomeScreen } from "./screens/HomeScreen";

const CityScreen = lazy(() => import("./screens/CityScreen"));
const PlaceScreen = lazy(() => import("./screens/PlaceScreen"));

export default function App() {
  const [slug, id] = usePath().split("/").filter(Boolean);
  const place = slug === "place" ? Number(id) : null;

  useEffect(() => {
    if (place !== null) player.stop();
  }, [place]);

  useEffect(() => {
    if (slug) return;
    player.stop();
    // Warm the city screen so a tap opens it at once.
    void import("./screens/CityScreen");
  }, [slug]);

  if (!slug) return <HomeScreen />;
  return (
    <ErrorBoundary key={`${slug}/${id}`} fallback={<LoadFailed />}>
      <Suspense fallback={<div className="city" />}>
        {place !== null ? (
          <PlaceScreen key={place} id={place} />
        ) : (
          <CityScreen slug={slug} />
        )}
      </Suspense>
    </ErrorBoundary>
  );
}

function LoadFailed() {
  return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
      <p>This screen did not load.</p>
      <button
        type="button"
        className="secondary-button"
        onClick={() => location.reload()}
      >
        Try again
      </button>
    </main>
  );
}
