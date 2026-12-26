/** An original drawn map, shown wherever a photograph or the live map is missing. */
export function AtlasFallback({ label }: { label?: string }) {
  return (
    <svg
      className="h-full w-full"
      viewBox="0 0 800 600"
      preserveAspectRatio="xMidYMid slice"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <rect width="800" height="600" fill="#e9eeec" />
      <path
        d="M-20 70C120 110 210 40 340 78s230 92 480 20v-130H-20Z"
        fill="#bcd5e3"
      />
      <path
        d="M96 372c60-44 190-38 214 24s-52 112-134 100-138-80-80-124Z"
        fill="#d3e4c8"
      />
      <path
        d="M560 196c48-30 124-12 130 40s-60 76-112 54-60-70-18-94Z"
        fill="#d3e4c8"
      />
      <g stroke="#fff" strokeWidth="9" fill="none">
        <path d="M-10 250 250 232l190 60 370-40M120 620l110-300 30-190M420 620 440 292l90-190M-10 450l330 40 250-90 250 40M640 620 570 400l90-300" />
      </g>
      <g stroke="#cdd6d3" strokeWidth="2" fill="none">
        <path d="m60 170 700 12M40 330l720 36M150 140l40 440M350 120l-14 470M700 130l30 450" />
      </g>
    </svg>
  );
}
