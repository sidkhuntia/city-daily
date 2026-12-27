import type { WalkKind } from "../../../shared/walk";

export function KindSwitch({
  kind,
  onChange,
}: {
  kind: WalkKind;
  onChange: (kind: WalkKind) => void;
}) {
  return (
    <div className="modes" role="group" aria-label="Who the walk is for">
      <button
        type="button"
        aria-pressed={kind === "visit"}
        onClick={() => onChange("visit")}
      >
        Visiting
      </button>
      <button
        type="button"
        aria-pressed={kind === "move"}
        onClick={() => onChange("move")}
      >
        Moving here
      </button>
    </div>
  );
}
