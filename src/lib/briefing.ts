import type {
  CityBundle,
  PronunciationClip,
  Track,
  TrackMode,
} from "../../shared/types";
import { player } from "../player/player";

export function findTrack(
  bundle: CityBundle,
  mode: TrackMode,
): Track | undefined {
  return (
    bundle.edition.tracks.find((t) => t.mode === mode) ??
    bundle.edition.tracks[0]
  );
}

/** Call synchronously from a click when `autoplay` is true. */
export function loadBriefing(
  bundle: CityBundle,
  mode: TrackMode,
  autoplay: boolean,
) {
  const track = findTrack(bundle, mode);
  if (!track) return;
  const { city, edition, media } = bundle;
  player.load({
    citySlug: city.slug,
    editionId: edition.id,
    track,
    autoplay,
    title:
      track.mode === "today" ? `${city.name} today` : `Discover ${city.name}`,
    artwork: media[city.heroMediaKey]?.src,
  });
}

/** Says just the place name, or stops it if that recording is already playing. */
export function playName(clip: PronunciationClip, playingKey: string | null) {
  if (playingKey === clip.key) player.stopClip();
  else
    player.playClip(clip, { startMs: clip.nameStartMs, endMs: clip.nameEndMs });
}
