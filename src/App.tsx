import { lazy, Suspense, useEffect } from "react";
import { usePath } from "./lib/router";
import { player } from "./player/player";
import { HomeScreen } from "./screens/HomeScreen";

const CityScreen = lazy(() => import("./screens/CityScreen"));

export default function App() {
  const slug = usePath().split("/").filter(Boolean)[0];

  useEffect(() => {
    if (slug) return;
    player.stop();
    // Warm the city screen so a tap opens it at once.
    void import("./screens/CityScreen");
  }, [slug]);

  if (!slug) return <HomeScreen />;
  return (
    <Suspense fallback={<div className="city" />}>
      <CityScreen key={slug} slug={slug} />
    </Suspense>
  );
}
