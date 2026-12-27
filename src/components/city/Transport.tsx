import { useEffect, useRef } from "react";
import type { ChapterId } from "../../../shared/types";
import type { PlayerStatus } from "../../player/types";
import { chapterLabel, type ChapterSpan } from "../../lib/story";
import {
  CaptionsIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  ReplayIcon,
} from "../Icons";

interface Props {
  status: PlayerStatus;
  disabled: boolean;
  captionsOn: boolean;
  /** False on the last chapter, where skipping forward has nowhere to go. */
  hasNext: boolean;
  /** What the skip buttons move by. */
  unit?: "chapter" | "stop";
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onReplaySentence: () => void;
  onCaptions: () => void;
}

export function Transport(props: Props) {
  const playing = props.status === "playing";
  const loading = props.status === "loading";
  const unit = props.unit ?? "chapter";
  const playLabel = playing
    ? "Pause"
    : props.status === "ended"
      ? "Play again"
      : "Play";
  return (
    <div className="transport" role="group" aria-label="Playback">
      <button
        type="button"
        className="icon-button"
        onClick={props.onReplaySentence}
        disabled={props.disabled}
        aria-label="Replay sentence"
        title="Replay sentence"
      >
        <ReplayIcon />
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={props.onPrevious}
        disabled={props.disabled}
        aria-label={`Previous ${unit}`}
        title={`Previous ${unit}`}
      >
        <PreviousIcon />
      </button>
      <button
        type="button"
        className="play-button"
        onClick={props.onToggle}
        disabled={props.disabled}
        aria-label={loading ? "Loading audio" : playLabel}
        title={playLabel}
      >
        {loading ? (
          <span className="spinner" />
        ) : playing ? (
          <PauseIcon size={26} />
        ) : (
          <PlayIcon size={26} />
        )}
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={props.onNext}
        disabled={props.disabled || !props.hasNext}
        aria-label={`Next ${unit}`}
        title={`Next ${unit}`}
      >
        <NextIcon />
      </button>
      <button
        type="button"
        className="icon-button toggle"
        onClick={props.onCaptions}
        aria-pressed={props.captionsOn}
        aria-label="Captions"
        title="Captions"
      >
        <CaptionsIcon />
      </button>
    </div>
  );
}

export function ChapterBar({
  spans,
  current,
  onSelect,
}: {
  spans: ChapterSpan[];
  current: ChapterId | null;
  onSelect: (chapter: ChapterId) => void;
}) {
  const chapters = [...new Set(spans.map((s) => s.chapter))];
  const bar = useRef<HTMLElement>(null);

  // Only when the chapter changes, so a listener's own swipe is left alone.
  useEffect(() => {
    const nav = bar.current;
    const button = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !button) return;
    const end = button.offsetLeft + button.offsetWidth;
    if (
      button.offsetLeft < nav.scrollLeft ||
      end > nav.scrollLeft + nav.clientWidth
    ) {
      nav.scrollLeft =
        button.offsetLeft - (nav.clientWidth - button.offsetWidth) / 2;
    }
  }, [current]);

  return (
    <nav ref={bar} className="chapters" aria-label="Chapters">
      {chapters.map((chapter) => (
        <button
          key={chapter}
          type="button"
          aria-current={current === chapter ? "true" : undefined}
          onClick={() => onSelect(chapter)}
        >
          {chapterLabel(chapter)}
        </button>
      ))}
    </nav>
  );
}
