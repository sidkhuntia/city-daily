import { useEffect, useRef } from "react";
import type { Segment } from "../../../shared/types";

interface Props {
  segment: Segment | undefined;
  wordIndex: number;
  /** Before playback starts, nothing is highlighted or dimmed. */
  still?: boolean;
  /** Set when the voice is a dataset recording rather than the host. */
  speakerNote: string | null;
}

/**
 * The whole sentence is laid out at once and only colours change, so nothing
 * moves as words are spoken. Long sentences scroll inside a fixed height.
 */
export function Captions({
  segment,
  wordIndex: spokenIndex,
  still,
  speakerNote,
}: Props) {
  const wordIndex = still ? Number.POSITIVE_INFINITY : spokenIndex;
  const box = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const container = box.current;
    if (!container) return;
    const word = current.current;
    if (!word) {
      container.scrollTop = 0;
      return;
    }
    const top = word.offsetTop;
    const bottom = top + word.offsetHeight;
    if (
      bottom > container.scrollTop + container.clientHeight ||
      top < container.scrollTop
    ) {
      container.scrollTop = Math.max(0, top - 4);
    }
  }, [segment?.id, wordIndex]);

  return (
    <div ref={box} className="captions">
      <p key={segment?.id}>
        {speakerNote && <span className="speaker">{speakerNote} </span>}
        {!segment?.words.length
          ? segment?.text
          : segment.words.map((word, i) => (
              <span key={`${word.startMs}-${i}`}>
                <span
                  ref={i === wordIndex ? current : undefined}
                  className={
                    i === wordIndex
                      ? "word word-on"
                      : i < wordIndex
                        ? "word"
                        : "word word-ahead"
                  }
                >
                  {word.text}
                </span>{" "}
              </span>
            ))}
      </p>
    </div>
  );
}
