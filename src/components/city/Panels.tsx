import type { CityBundle, Track } from "../../../shared/types";
import { clock, longDate } from "../../lib/format";
import { allSources, chapterLabel, chapterSpans } from "../../lib/story";

export function Transcript({
  track,
  segmentIndex,
  onSeek,
}: {
  track: Track;
  segmentIndex: number;
  onSeek: (ms: number) => void;
}) {
  return (
    <>
      <p className="fine">
        Choose a line to jump there. The briefing keeps playing.
      </p>
      {chapterSpans(track).map((span) => (
        <section key={span.startMs} className="sheet-section">
          <h3>{chapterLabel(span.chapter)}</h3>
          <ol className="transcript">
            {track.segments.map((segment, i) =>
              segment.startMs >= span.startMs &&
              segment.startMs < span.endMs ? (
                <li key={segment.id}>
                  <button
                    type="button"
                    aria-current={i === segmentIndex ? "true" : undefined}
                    onClick={() => onSeek(segment.startMs)}
                  >
                    <span className="transcript-time">
                      {clock(segment.startMs)}
                    </span>
                    <span>
                      {segment.speaker === "local" && (
                        <span className="speaker">Dataset recording. </span>
                      )}
                      {segment.text}
                    </span>
                  </button>
                </li>
              ) : null,
            )}
          </ol>
        </section>
      ))}
    </>
  );
}

export function Sources({
  bundle,
  track,
}: {
  bundle: CityBundle;
  track: Track;
}) {
  const photos = Object.values(bundle.media);
  return (
    <>
      <section className="sheet-section">
        <h3>Facts in this briefing</h3>
        <ul className="source-list">
          {allSources(bundle, track).map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.title}
              </a>
              <p className="fine">
                {source.publisher}
                {source.publishedAt &&
                  `. Published ${longDate(source.publishedAt)}`}
                {source.retrievedAt && `. Read ${longDate(source.retrievedAt)}`}
              </p>
            </li>
          ))}
        </ul>
      </section>
      {photos.length > 0 && (
        <section className="sheet-section">
          <h3>Photographs</h3>
          <ul className="source-list">
            {photos.map((photo) => (
              <li key={photo.key}>
                <a href={photo.sourceUrl} target="_blank" rel="noreferrer">
                  {photo.alt}
                </a>
                <p className="fine">
                  {photo.author},{" "}
                  <a href={photo.licenseUrl} target="_blank" rel="noreferrer">
                    {photo.license}
                  </a>
                  . {photo.modifications}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {bundle.clips.length > 0 && (
        <section className="sheet-section">
          <h3>Pronunciation recordings</h3>
          <p className="fine">
            Dataset sentences used as pronunciation examples, not announcements.
          </p>
          <ul className="source-list">
            {bundle.clips.map((clip) => (
              <li key={clip.key}>
                <a href={clip.sourceUrl} target="_blank" rel="noreferrer">
                  {clip.place}, {clip.accent} accent
                </a>
                <p className="fine">
                  {clip.attribution}.{" "}
                  <a href={clip.licenseUrl} target="_blank" rel="noreferrer">
                    {clip.license}
                  </a>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="fine">
        Map data © OpenStreetMap contributors, tiles by OpenFreeMap. The host
        voice is synthetic. Weather by{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        .
      </p>
    </>
  );
}
