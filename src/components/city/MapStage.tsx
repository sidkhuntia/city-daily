import { lazy, Suspense } from "react";
import type { CityMapProps } from "../../map/types";
import { AtlasFallback } from "../AtlasFallback";
import { ErrorBoundary } from "../ErrorBoundary";

const CityMap = lazy(() => import("../../map/CityMap"));

export function MapStage(props: CityMapProps) {
  const { top, right, bottom, left } = props.padding;
  return (
    <div className="absolute inset-0 isolate">
      <ErrorBoundary
        fallback={
          <>
            <AtlasFallback />
            <div
              className="absolute flex items-start justify-center"
              style={{ top, right, bottom, left }}
            >
              <div className="notice pointer-events-auto" role="alert">
                <p>The map didn’t load. You can still read the details.</p>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => window.location.reload()}
                >
                  Reload the page
                </button>
              </div>
            </div>
          </>
        }
      >
        <Suspense fallback={<AtlasFallback />}>
          <CityMap {...props} />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
