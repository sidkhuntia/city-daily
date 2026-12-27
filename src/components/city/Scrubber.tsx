import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { ChapterId } from "../../../shared/types";
import { clock } from "../../lib/format";
import { chapterLabel, type ChapterSpan } from "../../lib/story";

interface Props {
  spans: ChapterSpan[];
  positionMs: number;
  durationMs: number;
  onSeek: (ms: number) => void;
  label?: (chapter: ChapterId) => string;
}

export function Scrubber({
  spans,
  positionMs,
  durationMs,
  onSeek,
  label = chapterLabel,
}: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const duration = Math.max(1, durationMs);
  const position = Math.min(duration, drag ?? positionMs);
  const current =
    spans.find((s) => position >= s.startMs && position < s.endMs) ??
    spans[spans.length - 1];

  const msAt = (clientX: number) => {
    const rect = track.current!.getBoundingClientRect();
    return (
      Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * duration
    );
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!durationMs) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag(msAt(event.clientX));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: position - 5000,
      ArrowDown: position - 5000,
      ArrowRight: position + 5000,
      ArrowUp: position + 5000,
      PageDown: position - 15000,
      PageUp: position + 15000,
      Home: 0,
      End: duration,
    };
    if (!(event.key in steps) || !durationMs) return;
    event.preventDefault();
    onSeek(Math.min(duration, Math.max(0, steps[event.key])));
  };

  return (
    <div className="scrubber">
      <span className="scrubber-time">{clock(position)}</span>
      <div
        className="scrubber-hit"
        role="slider"
        tabIndex={0}
        aria-label="Position in the recording"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration / 1000)}
        aria-valuenow={Math.round(position / 1000)}
        aria-valuetext={`${clock(position)} of ${clock(durationMs)}${current ? `, ${label(current.chapter)}` : ""}`}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={(event) => drag !== null && setDrag(msAt(event.clientX))}
        onPointerUp={(event) => {
          if (drag === null) return;
          setDrag(null);
          onSeek(msAt(event.clientX));
        }}
        onPointerCancel={() => setDrag(null)}
      >
        <div ref={track} className="scrubber-track">
          <div className="scrubber-marks">
            {spans.map((span) => (
              <span
                key={span.startMs}
                className="scrubber-span"
                style={{ flexGrow: span.endMs - span.startMs }}
                title={label(span.chapter)}
              >
                <span
                  style={{
                    width: `${Math.min(100, Math.max(0, ((position - span.startMs) / Math.max(1, span.endMs - span.startMs)) * 100))}%`,
                  }}
                />
              </span>
            ))}
          </div>
          <span
            className="scrubber-thumb"
            style={{ left: `${(position / duration) * 100}%` }}
          />
        </div>
      </div>
      <span className="scrubber-time">{clock(durationMs)}</span>
    </div>
  );
}
