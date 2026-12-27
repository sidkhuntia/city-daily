import type { ReactNode } from "react";
import type { WeatherIcon } from "../lib/weather";

function Svg({ size = 24, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

type Props = { size?: number };

export const PlayIcon = (p: Props) => (
  <Svg {...p}>
    <path
      d="M7.5 4.8v14.4a1 1 0 0 0 1.5.86l11.4-7.2a1 1 0 0 0 0-1.72L9 3.94a1 1 0 0 0-1.5.86Z"
      fill="currentColor"
      stroke="none"
    />
  </Svg>
);
export const PauseIcon = (p: Props) => (
  <Svg {...p}>
    <rect
      x="6"
      y="4"
      width="4.2"
      height="16"
      rx="1.2"
      fill="currentColor"
      stroke="none"
    />
    <rect
      x="13.8"
      y="4"
      width="4.2"
      height="16"
      rx="1.2"
      fill="currentColor"
      stroke="none"
    />
  </Svg>
);
export const PreviousIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M18.5 5.6v12.8L9 12l9.5-6.4Z" fill="currentColor" />
    <path d="M5.5 5v14" strokeWidth="2.2" />
  </Svg>
);
export const NextIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M5.5 5.6v12.8L15 12 5.5 5.6Z" fill="currentColor" />
    <path d="M18.5 5v14" strokeWidth="2.2" />
  </Svg>
);
export const ReplayIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" />
    <path d="M6.6 2.8v4.1h4.1" />
  </Svg>
);
export const CaptionsIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M10 10.2a2.4 2.4 0 1 0 0 3.6M17 10.2a2.4 2.4 0 1 0 0 3.6" />
  </Svg>
);
export const BackIcon = (p: Props) => (
  <Svg {...p}>
    <path d="m14.5 5-7 7 7 7" />
  </Svg>
);
export const CloseIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);
export const SpeakerIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4v-5Z" />
    <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.5a8 8 0 0 1 0 11" />
  </Svg>
);
export const MicIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </Svg>
);

export const StopIcon = (p: Props) => (
  <Svg {...p}>
    <rect
      x="6.5"
      y="6.5"
      width="11"
      height="11"
      rx="1.5"
      fill="currentColor"
      stroke="none"
    />
  </Svg>
);

export function WeatherGlyph({
  icon,
  size = 20,
}: {
  icon: WeatherIcon;
  size?: number;
}) {
  const cloud =
    "M7.5 18.5h9.2a3.8 3.8 0 0 0 .5-7.57A5.5 5.5 0 0 0 6.6 12.1a3.25 3.25 0 0 0 .9 6.4Z";
  const low =
    "M7.5 15h9.2a3.8 3.8 0 0 0 .5-7.57A5.5 5.5 0 0 0 6.6 8.6a3.25 3.25 0 0 0 .9 6.4Z";
  return (
    <Svg size={size}>
      {icon === "sun" && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5" />
        </>
      )}
      {icon === "partly" && (
        <>
          <path d="M8 6.5V5M3.8 8.3 2.7 7.2M12.2 8.3l1.1-1.1M2.8 12.500H1.5" />
          <path d="M5 13a3.6 3.6 0 0 1 6.200-4" />
          <path d={cloud} />
        </>
      )}
      {icon === "cloud" && <path d={cloud} />}
      {icon === "fog" && (
        <>
          <path d={low} />
          <path d="M5 18.5h14M8 21.5h8" />
        </>
      )}
      {icon === "rain" && (
        <>
          <path d={low} />
          <path d="m8.5 17.8-1 2.7M13 17.8l-1 2.7M17.500 17.8l-1 2.7" />
        </>
      )}
      {icon === "snow" && (
        <>
          <path d={low} />
          <path
            d="M8 18.8h.01M12 20.800h.01M16 18.8h.01M12 17.8h.01"
            strokeWidth="2.6"
          />
        </>
      )}
      {icon === "storm" && (
        <>
          <path d={low} />
          <path d="m12.5 15.5-2.2 3.8h3l-1.8 3.2" />
        </>
      )}
    </Svg>
  );
}
