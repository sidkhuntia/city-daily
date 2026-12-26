import type { PronunciationClip } from "../../../shared/types";
import { playName } from "../../lib/briefing";
import { SpeakerIcon, StopIcon } from "../Icons";

export function Pronunciation({
  clips,
  playingKey,
}: {
  clips: PronunciationClip[];
  playingKey: string | null;
}) {
  if (!clips.length) return null;
  return (
    <div className="pronounce">
      <h3>Hear “{clips[0].place}” said aloud</h3>
      <div className="flex flex-wrap gap-2">
        {clips.map((clip) => (
          <button
            key={clip.key}
            type="button"
            className="accent-button"
            aria-pressed={playingKey === clip.key}
            onClick={() => playName(clip, playingKey)}
          >
            {playingKey === clip.key ? (
              <StopIcon size={18} />
            ) : (
              <SpeakerIcon size={18} />
            )}
            {clip.accent}
            <span className="sr-only"> accent</span>
          </button>
        ))}
      </div>
      <p className="fine">
        Dataset recordings showing pronunciation, not station or transport
        announcements.
      </p>
    </div>
  );
}
