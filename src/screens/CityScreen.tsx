import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { CityBundle, TrackMode } from "../../shared/types";
import { AskPanel } from "../components/ask/AskPanel";
import { AtlasFallback } from "../components/AtlasFallback";
import {
  BackIcon,
  PlayIcon,
  SpeakerIcon,
  StopIcon,
  WeatherGlyph,
} from "../components/Icons";
import { Photo, PhotoCredit } from "../components/Photo";
import { Sheet } from "../components/Sheet";
import { Wordmark } from "../components/Wordmark";
import { Captions } from "../components/city/Captions";
import { AllCards, CardList } from "../components/city/Cards";
import { MapStage } from "../components/city/MapStage";
import { Sources, Transcript } from "../components/city/Panels";
import { Pronunciation } from "../components/city/Pronunciation";
import { Scrubber } from "../components/city/Scrubber";
import { ChapterBar, Transport } from "../components/city/Transport";
import { findTrack, loadBriefing, playName } from "../lib/briefing";
import { useCityData } from "../lib/data";
import { dateIn, localTime, longDate } from "../lib/format";
import {
  useAfter,
  useMediaQuery,
  useNow,
  useOnline,
  useSize,
} from "../lib/hooks";
import { takePlayRequest } from "../lib/intent";
import { goHome } from "../lib/router";
import {
  chapterHeading,
  chapterLabel,
  chapterSpans,
  clipsFor,
  momentForPin,
  momentForSegment,
  sortedCards,
  type Moment,
} from "../lib/story";
import { describeWeather, useWeather } from "../lib/weather";
import { player } from "../player/player";
import { usePlayer } from "../player/usePlayer";

type Panel = "transcript" | "sources" | "cards" | null;

/**
 * The bundle that matches what is playing. A newer edition is held back until
 * the listener asks for it, so pins and photographs keep agreeing with the voice.
 */
function useEdition(slug: string) {
  const latest = useCityData(slug);
  const snapshot = usePlayer();
  const [held, setHeld] = useState<CityBundle | null>(null);
  const playing = snapshot.citySlug === slug ? snapshot.editionId : null;
  if (latest && latest !== held && (!playing || latest.edition.id === playing))
    setHeld(latest);
  const stale = !!(
    latest &&
    playing &&
    latest.edition.id !== playing &&
    held?.edition.id === playing
  );
  return { bundle: stale ? held : latest, newer: stale ? latest : null };
}

export default function CityScreen({ slug }: { slug: string }) {
  const { bundle, newer } = useEdition(slug);

  useEffect(() => {
    // Never let the previous city talk over this one.
    const { citySlug } = player.getSnapshot();
    if (citySlug && citySlug !== slug) player.stop();
  }, [slug]);

  useEffect(() => {
    document.title = bundle ? `${bundle.city.name} | City Daily` : "City Daily";
  }, [bundle]);

  useEffect(() => {
    if (!bundle) return;
    const snapshot = player.getSnapshot();
    if (snapshot.citySlug === slug && snapshot.track) return;
    loadBriefing(bundle, "discover", takePlayRequest(slug));
  }, [bundle, slug]);

  if (bundle === undefined) return <Loading />;
  if (bundle === null || !findTrack(bundle, "discover"))
    return <NotFound slug={slug} />;
  return <Briefing bundle={bundle} newer={newer} />;
}

function Loading() {
  const slow = useAfter(8000);
  const online = useOnline();
  return (
    <main className="city" aria-busy="true">
      <div className="absolute inset-0">
        <AtlasFallback />
      </div>
      <div className="city-loading">
        <button
          type="button"
          className="icon-button"
          onClick={goHome}
          aria-label="All cities"
        >
          <BackIcon />
        </button>
        <span className="skeleton skeleton-title" />
        <span className="skeleton city-loading-photo" />
        <span className="skeleton skeleton-line" />
        <span className="skeleton skeleton-line short" />
        <p className="fine" role="status">
          {!online
            ? "You’re offline. Reconnect to load this city."
            : slow
              ? "Still trying to reach the newsroom."
              : "Tuning in"}
        </p>
      </div>
    </main>
  );
}

function NotFound({ slug }: { slug: string }) {
  return (
    <main className="home">
      <header className="masthead">
        <p>
          <Wordmark />
        </p>
      </header>
      <div className="empty">
        <h1 className="empty-title">No briefing for “{slug}”</h1>
        <p>We don’t have an edition for this city.</p>
        <button type="button" className="primary-button" onClick={goHome}>
          See all cities
        </button>
      </div>
    </main>
  );
}

function Briefing({
  bundle,
  newer,
}: {
  bundle: CityBundle;
  newer: CityBundle | null;
}) {
  const weather = useWeather(bundle.city, bundle.weather);
  const snapshot = usePlayer();
  const now = useNow();
  const online = useOnline();
  const desktop = useMediaQuery("(min-width: 1024px)");
  // A phone on its side: the sheet and player take a column, the map the rest.
  const sideways = useMediaQuery(
    "(max-width: 1023px) and (orientation: landscape) and (max-height: 560px)",
  );

  const [selected, setSelected] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const [resumeAfter, setResumeAfter] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [panel, setPanel] = useState<Panel>(null);
  const [expanded, setExpanded] = useState(false);
  const [asking, setAsking] = useState(false);

  const mine = snapshot.citySlug === bundle.city.slug ? snapshot : null;
  const mode: TrackMode = mine?.mode ?? "discover";
  const track = mine?.track ?? findTrack(bundle, mode)!;
  const segmentIndex = Math.max(0, mine?.segmentIndex ?? 0);
  const segment = track.segments[segmentIndex];
  const status = mine?.status ?? "idle";
  const positionMs = mine?.positionMs ?? 0;
  const durationMs = mine?.durationMs || track.durationMs;
  const spans = useMemo(() => chapterSpans(track), [track]);

  const narrated = momentForSegment(bundle, track, segmentIndex);
  const moment: Moment =
    (selected && momentForPin(bundle, selected)) || narrated;
  const activePinKey = useMemo(() => {
    // A line about a route alone lets the map frame the whole route.
    const current = track.segments[segmentIndex];
    if (current?.routeKey && !current.pinKey) return null;
    for (let i = segmentIndex; i >= 0; i--) {
      const key = track.segments[i]?.pinKey;
      if (key) return key;
    }
    return null;
  }, [track, segmentIndex]);
  const route = bundle.routes.find((r) => r.key === segment?.routeKey) ?? null;
  const clips = clipsFor(
    bundle,
    moment.pin,
    selected ? undefined : segment?.clipKey,
  );
  const spoken = bundle.clips.find((c) => c.key === segment?.clipKey);
  const speakerNote =
    segment?.speaker === "local"
      ? `Dataset recording${spoken ? `, ${spoken.accent} accent` : ""}.`
      : null;

  const unstarted =
    (status === "paused" || status === "idle") && positionMs === 0 && !selected;
  const showResume = !follow || selected !== null;
  const today = dateIn(bundle.city.timezone, now);

  const resume = useCallback(() => {
    setSelected(null);
    setFollow(true);
    if (resumeAfter) player.play();
    setResumeAfter(false);
  }, [resumeAfter]);

  /** Any playback command means the listener wants to follow along again. */
  const followAgain = () => {
    setSelected(null);
    setFollow(true);
    setResumeAfter(false);
  };
  const toggle = () => {
    if (status !== "playing") followAgain();
    player.toggle();
  };
  const seek = (ms: number) => {
    followAgain();
    player.seek(ms);
  };

  const selectPin = useCallback((key: string) => {
    if (player.getSnapshot().status === "playing") {
      setResumeAfter(true);
      player.pause();
    }
    setSelected(key);
    setFollow(false);
    setPanel(null);
  }, []);
  const userInteract = useCallback(() => setFollow(false), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      const target = event.target as HTMLElement;
      if (
        target.closest(
          "button, a, input, select, textarea, dialog, [role=slider]",
        )
      )
        return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const loadMode = (next: CityBundle, nextMode: TrackMode) => {
    followAgain();
    loadBriefing(next, nextMode, true);
  };

  // Overlay sizes become map padding, so the active pin is never underneath one.
  const [topRef, top] = useSize<HTMLDivElement>();
  const [bottomRef, bottom] = useSize<HTMLDivElement>();
  const [sideRef, side] = useSize<HTMLElement>();
  const [dockRef, dock] = useSize<HTMLDivElement>();
  const [collapsedHeight, setCollapsedHeight] = useState(0);
  useEffect(() => {
    if (desktop || expanded || !bottom.height) return;
    const id = window.setTimeout(() => setCollapsedHeight(bottom.height), 260);
    return () => window.clearTimeout(id);
  }, [desktop, expanded, bottom.height]);
  // On a phone the mode switch (or "Resume", in its place) floats over the map too.
  const padTop = desktop ? 80 : top.height + 64;
  const padBottom = desktop
    ? dock.height + (captionsOn ? 128 : 32)
    : sideways
      ? 24
      : (collapsedHeight || 420) + 16;
  const padLeft = desktop ? side.width + 24 : sideways ? bottom.width + 24 : 24;
  const padRight = desktop ? 48 : 24;
  const padding = useMemo(
    () => ({ top: padTop, right: padRight, bottom: padBottom, left: padLeft }),
    [padTop, padRight, padBottom, padLeft],
  );

  const rail = useRef<HTMLElement | null>(null);
  const railRef = useCallback(
    (node: HTMLElement | null) => {
      rail.current = node;
      sideRef(node);
    },
    [sideRef],
  );
  useEffect(() => {
    if (selected) rail.current?.scrollTo({ top: 0 });
  }, [selected]);

  const openAsk = () => {
    // The briefing should not talk while someone is reading an answer.
    if (status === "playing") player.pause();
    setAsking(true);
  };
  const ask = (
    <AskPanel
      key={bundle.city.slug}
      place={{ kind: "guide", slug: bundle.city.slug }}
      cityName={bundle.city.name}
      pins={bundle.pins}
      onShowPin={(key) => {
        selectPin(key);
        if (!desktop) setAsking(false);
      }}
    />
  );

  const map = (
    <MapStage
      center={bundle.city.center}
      zoom={bundle.city.zoom}
      pins={bundle.pins}
      activePinKey={activePinKey}
      selectedPinKey={selected}
      route={route}
      camera={segment?.camera ?? null}
      follow={follow}
      onSelectPin={selectPin}
      onUserInteract={userInteract}
      padding={padding}
    />
  );

  const sky = weather ? describeWeather(weather.code) : null;
  const facts = (
    <p className="city-facts">
      <span>
        <span className="sr-only">Local time </span>
        {localTime(bundle.city.timezone, now)}
      </span>
      {weather && sky && (
        <span className="inline-flex items-center gap-1">
          <WeatherGlyph icon={sky.icon} size={18} />
          {Math.round(weather.temperatureC)}°
          <span className="sr-only"> {sky.label}</span>
          {desktop && (
            <span aria-hidden="true"> {sky.label.toLowerCase()}</span>
          )}
        </span>
      )}
      <span>
        {bundle.edition.localDate >= today
          ? longDate(bundle.edition.localDate)
          : `Edition from ${longDate(bundle.edition.localDate)}`}
      </span>
    </p>
  );

  const modes = bundle.edition.tracks.length > 1 && (
    <div className="modes" role="group" aria-label="Briefing">
      {(["discover", "today"] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => mode !== m && loadMode(bundle, m)}
        >
          {m === "discover"
            ? `Discover ${bundle.city.name}`
            : `${bundle.city.name} today`}
        </button>
      ))}
    </div>
  );

  const notices = (
    <>
      {status === "error" && (
        <div className="notice" role="alert">
          <p>The audio couldn’t load.</p>
          <button
            type="button"
            className="text-button"
            onClick={() => loadMode(bundle, mode)}
          >
            Try again
          </button>
        </div>
      )}
      {status !== "error" && mine?.error && (
        <div className="notice" role="alert">
          <p>{mine.error}</p>
        </div>
      )}
      {!online && (
        <div className="notice" role="status">
          <p>You’re offline. The map and photographs may be incomplete.</p>
        </div>
      )}
      {newer && (
        <div className="notice" role="status">
          <p>New edition ready</p>
          <button
            type="button"
            className="text-button"
            onClick={() => loadMode(newer, mode)}
          >
            Play it
          </button>
        </div>
      )}
    </>
  );

  const resumeButton = showResume && (
    <button type="button" className="primary-button" onClick={resume}>
      {selected ? "Resume briefing" : "Follow the briefing"}
    </button>
  );

  const startButton = unstarted && !expanded && (
    <button type="button" className="start-button" onClick={toggle}>
      <span className="start-icon">
        <PlayIcon size={30} />
      </span>
      Play the briefing
    </button>
  );

  const captions = captionsOn && (
    <Captions
      segment={segment}
      wordIndex={mine?.wordIndex ?? -1}
      still={unstarted}
      speakerNote={speakerNote}
    />
  );

  const scrubber = (
    <Scrubber
      spans={spans}
      positionMs={positionMs}
      durationMs={durationMs}
      onSeek={seek}
    />
  );
  const transport = (
    <Transport
      status={status}
      disabled={!mine}
      captionsOn={captionsOn}
      hasNext={spans.slice(1).some((s) => s.startMs > positionMs)}
      onToggle={toggle}
      onPrevious={() => {
        followAgain();
        player.previousChapter();
      }}
      onNext={() => {
        followAgain();
        player.nextChapter();
      }}
      onReplaySentence={() => {
        followAgain();
        player.replaySentence();
      }}
      onCaptions={() => setCaptionsOn((on) => !on)}
    />
  );
  const chapterBar = (
    <ChapterBar
      spans={spans}
      current={spans.length ? (segment?.chapter ?? null) : null}
      onSelect={(chapter) => {
        followAgain();
        player.goToChapter(chapter);
      }}
    />
  );

  // The card already on screen as "why it matters" is not listed twice.
  const chapterCards = sortedCards(
    bundle.cards.filter(
      (c) => c.chapter === moment.chapter && c.summary !== moment.why,
    ),
  );
  const more = (
    <>
      {chapterCards.length > 0 && (
        <section className="more">
          <h3>{chapterHeading(moment.chapter)}</h3>
          <CardList
            bundle={bundle}
            cards={chapterCards}
            onShow={(key) => {
              selectPin(key);
              setExpanded(false);
            }}
          />
        </section>
      )}
      <button
        type="button"
        className="secondary-button"
        onClick={() => setPanel("cards")}
      >
        All recommendations
      </button>
    </>
  );

  const sourceLine = moment.source && (
    <p className="fine">
      Source:{" "}
      <a href={moment.source.url} target="_blank" rel="noreferrer">
        {moment.source.publisher}
      </a>
    </p>
  );

  const announcement = `${selected ? "Selected place" : chapterLabel(moment.chapter)}: ${moment.title}`;

  return (
    <main className="city" data-sideways={sideways || undefined}>
      {map}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {desktop ? (
        <>
          <aside
            ref={railRef}
            className="rail"
            style={{ bottom: dock.height }}
            aria-label={`${bundle.city.name} briefing`}
          >
            <header className="rail-head">
              <button type="button" className="back-link" onClick={goHome}>
                <BackIcon size={18} />
                All cities
              </button>
              <h1 className="rail-city">{bundle.city.name}</h1>
              {facts}
              {asking ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setAsking(false)}
                >
                  Back to the briefing
                </button>
              ) : (
                <button type="button" className="ask-open" onClick={openAsk}>
                  Ask anything about {bundle.city.name}
                </button>
              )}
            </header>
            {asking && ask}
            <div hidden={asking}>
              <article key={moment.title} className="now">
                <figure className="now-photo">
                  <Photo asset={moment.media} eager />
                  {moment.media && <PhotoCredit asset={moment.media} />}
                </figure>
                <h2 className="now-title">{moment.title}</h2>
                <p className="now-why">{moment.why}</p>
                {sourceLine}
              </article>
              <Pronunciation clips={clips} playingKey={mine?.clipKey ?? null} />
              {more}
            </div>
          </aside>

          <div className="map-tools">
            {modes}
            {notices}
          </div>

          <div
            className="stage"
            style={{ left: side.width, bottom: dock.height }}
          >
            <div className="stage-middle">{startButton}</div>
            {resumeButton}
            {/* A tapped pin has the floor; its details are in the rail. */}
            {!selected && captions}
          </div>

          <div ref={dockRef} className="dock dock-wide">
            <div className="dock-row">
              {transport}
              {scrubber}
            </div>
            <div className="dock-row">
              {chapterBar}
              <div className="dock-links">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setPanel("transcript")}
                >
                  Transcript
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setPanel("sources")}
                >
                  Sources
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div ref={topRef} className="topbar">
            <button
              type="button"
              className="icon-button"
              onClick={goHome}
              aria-label="All cities"
            >
              <BackIcon />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="topbar-city">{bundle.city.name}</h1>
              {facts}
            </div>
            <button type="button" className="primary-button" onClick={openAsk}>
              Ask
            </button>
          </div>
          <div className="floating" style={{ top: top.height + 8 }}>
            {showResume ? resumeButton : modes}
            {notices}
          </div>
          <div
            className="stage"
            style={{
              top: top.height + 56,
              bottom: sideways ? 0 : collapsedHeight,
            }}
          >
            <div className="stage-middle">{startButton}</div>
          </div>

          <div ref={bottomRef} className="stack">
            <MobileSheet
              expanded={expanded}
              onExpanded={setExpanded}
              height={`calc(100dvh - ${top.height + dock.height}px)`}
              onTranscript={() => setPanel("transcript")}
              onSources={() => setPanel("sources")}
            >
              <figure key={moment.title} className="now-photo now">
                <Photo asset={moment.media} eager />
                {moment.media && <PhotoCredit asset={moment.media} />}
                <figcaption>
                  <div className="min-w-0">
                    <h2 className="now-title">{moment.title}</h2>
                    {/* A tapped place prints this in full below the photo. */}
                    {!(selected && captionsOn) && (
                      <p className="now-why">{moment.why}</p>
                    )}
                  </div>
                  {clips[0] && (
                    <button
                      type="button"
                      className="say-button"
                      aria-label={
                        mine?.clipKey === clips[0].key
                          ? "Stop the recording"
                          : `Hear ${clips[0].place} said, ${clips[0].accent} accent. A dataset recording.`
                      }
                      onClick={() => playName(clips[0], mine?.clipKey ?? null)}
                    >
                      {mine?.clipKey === clips[0].key ? (
                        <StopIcon />
                      ) : (
                        <SpeakerIcon />
                      )}
                    </button>
                  )}
                </figcaption>
              </figure>
              {selected && captionsOn ? (
                <div className="captions">
                  <p>{moment.why}</p>
                </div>
              ) : (
                captions
              )}
              {expanded && (
                <div className="sheet-more">
                  <p className="now-why-full">{moment.why}</p>
                  {sourceLine}
                  <Pronunciation
                    clips={clips}
                    playingKey={mine?.clipKey ?? null}
                  />
                  {more}
                </div>
              )}
            </MobileSheet>
            <div ref={dockRef} className="dock">
              {scrubber}
              {transport}
              {chapterBar}
            </div>
          </div>
        </>
      )}

      <Sheet
        open={asking && !desktop}
        title={`Ask about ${bundle.city.name}`}
        onClose={() => setAsking(false)}
      >
        {ask}
      </Sheet>
      <Sheet
        open={panel === "transcript"}
        title="Transcript"
        onClose={() => setPanel(null)}
      >
        <Transcript
          track={track}
          segmentIndex={mine?.segmentIndex ?? -1}
          onSeek={seek}
        />
      </Sheet>
      <Sheet
        open={panel === "sources"}
        title="Sources and credits"
        onClose={() => setPanel(null)}
      >
        <Sources bundle={bundle} track={track} />
      </Sheet>
      <Sheet
        open={panel === "cards"}
        title={`All recommendations for ${bundle.city.name}`}
        onClose={() => setPanel(null)}
      >
        <AllCards
          bundle={bundle}
          onShow={(key) => {
            selectPin(key);
            setExpanded(false);
          }}
        />
      </Sheet>
    </main>
  );
}

function MobileSheet({
  expanded,
  onExpanded,
  height,
  onTranscript,
  onSources,
  children,
}: {
  expanded: boolean;
  onExpanded: (value: boolean) => void;
  height: string;
  onTranscript: () => void;
  onSources: () => void;
  children: ReactNode;
}) {
  const swiped = useRef(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!expanded && body.current) body.current.scrollTop = 0;
  }, [expanded]);

  // The release is read from the window: a mouse drag ends outside the drawer.
  const down = (event: PointerEvent) => {
    const startY = event.clientY;
    swiped.current = false;
    const done = (end: globalThis.PointerEvent) => {
      window.removeEventListener("pointerup", done);
      window.removeEventListener("pointercancel", done);
      if (end.type === "pointercancel") return;
      const dy = end.clientY - startY;
      swiped.current = Math.abs(dy) > 36;
      if (dy < -36) onExpanded(true);
      else if (dy > 36) onExpanded(false);
    };
    window.addEventListener("pointerup", done);
    window.addEventListener("pointercancel", done);
  };

  return (
    <section
      className="drawer"
      data-expanded={expanded}
      style={expanded ? { height } : undefined}
      aria-label="Now playing"
      onKeyDown={(event) => event.key === "Escape" && onExpanded(false)}
    >
      <div className="drawer-head" onPointerDown={down}>
        <button type="button" className="text-button" onClick={onTranscript}>
          Transcript
        </button>
        <button
          type="button"
          className="drawer-handle"
          aria-expanded={expanded}
          aria-label={expanded ? "Show less" : "Show more"}
          onClick={(event) => {
            // A drag that ends on the handle must not toggle a second time.
            if (swiped.current && event.detail > 0) return;
            onExpanded(!expanded);
          }}
        >
          <span />
        </button>
        <button type="button" className="text-button" onClick={onSources}>
          Sources
        </button>
      </div>
      <div ref={body} className="drawer-body">
        <div
          className="drawer-grab"
          onPointerDown={(e) => !expanded && down(e)}
        >
          {children}
        </div>
      </div>
    </section>
  );
}
