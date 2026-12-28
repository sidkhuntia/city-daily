import { Overview } from "../components/walk/Overview";
import { overviewSpots } from "../lib/overview";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AREA_KEY,
  walkPath,
  type AreaView,
  type WalkKind,
  type WalkView,
} from "../../shared/walk";
import { AskPanel } from "../components/ask/AskPanel";
import { AtlasFallback } from "../components/AtlasFallback";
import { BackIcon, PlayIcon, WeatherGlyph } from "../components/Icons";
import { Photo, PhotoCredit } from "../components/Photo";
import { Captions } from "../components/city/Captions";
import { MapStage } from "../components/city/MapStage";
import { Scrubber } from "../components/city/Scrubber";
import { Transport } from "../components/city/Transport";
import { KindSwitch } from "../components/walk/KindSwitch";
import { MoneyPanel } from "../components/walk/Money";
import { EatPanel, GroceriesPanel, SeePanel } from "../components/walk/Spots";
import { TransitPanel } from "../components/walk/Transit";
import { localTime, spokenLength } from "../lib/format";
import { useAfter, useMediaQuery, useNow, useSize } from "../lib/hooks";
import { goHome, navigate, replacePath } from "../lib/router";
import { chapterSpans } from "../lib/story";
import {
  areaKeyOf,
  loadWalk,
  minutesText,
  nameFromSlug,
  pinsOf,
  rememberKind,
  routeOf,
  stopLabel,
  stopOf,
  useWalk,
  walkSlug,
} from "../lib/walk";
import { describeWeather, useWeather } from "../lib/weather";
import { player } from "../player/player";
import { usePlayer } from "../player/usePlayer";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "see", label: "See" },
  { id: "eat", label: "Eat" },
  { id: "groceries", label: "Groceries" },
  { id: "transit", label: "Travel" },
  { id: "money", label: "Money" },
  { id: "ask", label: "Ask" },
  { id: "walk", label: "Audio walk" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function WalkScreen({
  slug,
  kind,
}: {
  slug: string;
  kind: WalkKind;
}) {
  const key = areaKeyOf(slug);
  if (!key || !AREA_KEY.test(key)) {
    return (
      <Message title="That place isn’t in the address">
        <p>Search for the neighbourhood on the front page instead.</p>
      </Message>
    );
  }
  return <Area key={key} areaKey={key} slug={slug} kind={kind} />;
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="home">
      <div className="empty">
        <h1 className="empty-title">{title}</h1>
        {children}
        <button type="button" className="primary-button" onClick={goHome}>
          Choose another place
        </button>
      </div>
    </main>
  );
}

function Area({
  areaKey,
  slug,
  kind,
}: {
  areaKey: string;
  slug: string;
  kind: WalkKind;
}) {
  const { area, walk, problem, retry } = useWalk(areaKey, kind);
  const name = area?.name || nameFromSlug(slug) || "this area";

  useEffect(() => {
    document.title = `${name} | City Daily`;
  }, [name]);

  if (!area?.name) {
    if (problem || walk?.status === "failed") {
      return (
        <Message title={`${name} isn’t ready`}>
          <p>
            {problem ??
              "The map didn’t recognise this as a neighbourhood. Try a nearby one."}
          </p>
        </Message>
      );
    }
    return (
      <main className="walk" aria-busy="true">
        <header className="walk-head">
          <BackLink />
          <h1 className="rail-city">{name}</h1>
          <p className="fine" role="status">
            Finding it on the map
          </p>
        </header>
        <div className="walk-map">
          <AtlasFallback />
        </div>
      </main>
    );
  }
  return (
    <Guide
      area={area}
      walk={walk ?? null}
      kind={kind}
      problem={problem}
      onRetry={retry}
    />
  );
}

function BackLink() {
  return (
    <button type="button" className="back-link" onClick={goHome}>
      <BackIcon size={18} />
      City Daily
    </button>
  );
}

const STEPS = [
  { status: "surveying", label: "Reading the map and the guidebooks" },
  { status: "writing", label: "Writing the walk and checking each line" },
  { status: "recording", label: "Recording the voice" },
] as const;

function Progress({ walk }: { walk: WalkView | null }) {
  const slow = useAfter(120_000);
  const at = STEPS.findIndex((s) => s.status === walk?.status);
  return (
    <div className="walk-progress" role="status">
      <p className="walk-lead">
        This walk is being made now. It takes about a minute, and the other tabs
        already work.
      </p>
      <ol>
        {STEPS.map((step, i) => (
          <li
            key={step.status}
            data-state={
              i < at ? "done" : i === Math.max(0, at) ? "now" : "next"
            }
          >
            {i === Math.max(0, at) && (
              <span className="ask-pulse" aria-hidden="true" />
            )}
            {step.label}
            {i < at && <span className="fine"> Done</span>}
          </li>
        ))}
      </ol>
      {slow && (
        <p className="fine">
          The free writing service is busy, so this one is waiting its turn. You
          can leave the page; the walk will be here when you come back.
        </p>
      )}
    </div>
  );
}

function Guide({
  area,
  walk,
  kind,
  problem,
  onRetry,
}: {
  area: AreaView;
  walk: WalkView | null;
  kind: WalkKind;
  problem: string | null;
  onRetry: () => void;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const now = useNow();
  const snapshot = usePlayer();
  const [tab, setTab] = useState<Tab>("overview");
  const [selected, setSelected] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [dockRef, dock] = useSize<HTMLDivElement>();
  const body = useRef<HTMLDivElement>(null);

  const slug = walkSlug(area.key);
  const track = walk?.track ?? null;
  const mine =
    track && snapshot.citySlug === slug && snapshot.track?.mode === kind
      ? snapshot
      : null;
  const playing = mine?.track ?? track;
  const status = mine?.status ?? "idle";
  const positionMs = mine?.positionMs ?? 0;
  const segment = playing?.segments[Math.max(0, mine?.segmentIndex ?? 0)];
  const spans = useMemo(
    () => (playing ? chapterSpans(playing) : []),
    [playing],
  );
  const stops = useMemo(() => walk?.stops ?? [], [walk?.stops]);
  const unstarted =
    (status === "idle" || status === "paused") && positionMs === 0;
  const current = unstarted ? -1 : stopOf(segment?.chapter);

  // Get the recording ready without playing it, so the first tap is instant.
  useEffect(() => {
    if (tab !== "walk" || !walk?.track) return;
    const loaded = player.getSnapshot();
    if (loaded.citySlug === slug && loaded.editionId === walk.editionId) return;
    if (loaded.status === "playing" && loaded.citySlug === slug) return;
    loadWalk(area, walk, false);
  }, [area, slug, walk, tab]);

  const weather = useWeather(
    useMemo(
      () => ({ slug, center: area.center, timezone: area.timezone }),
      [slug, area.center, area.timezone],
    ),
    null,
  );
  const sky = weather ? describeWeather(weather.code) : null;

  const { nearby } = area;
  const pins = useMemo(() => {
    if (tab === "walk") return pinsOf(stops);
    if (!nearby) return [];
    if (tab === "overview") return pinsOf(overviewSpots(nearby, kind));
    if (tab === "see") return pinsOf(nearby.sights);
    if (tab === "eat") return pinsOf(nearby.food);
    if (tab === "groceries") {
      return pinsOf([...nearby.groceries, ...nearby.services]);
    }
    if (tab === "transit") return pinsOf(nearby.stops);
    if (tab === "ask") {
      return pinsOf([
        ...nearby.sights,
        ...nearby.food,
        ...nearby.groceries,
        ...nearby.services,
        ...nearby.stops,
      ]);
    }
    return [];
  }, [tab, stops, nearby, kind]);
  const shownPins = useMemo(
    // Fifty pins would bury the map; questions show only what they name.
    () => (tab === "ask" ? pins.filter((p) => p.key === selected) : pins),
    [tab, pins, selected],
  );
  const route = useMemo(
    () => (tab === "walk" && walk ? routeOf(area.key, walk) : null),
    [tab, walk, area.key],
  );

  const choose = (next: Tab) => {
    if (tab === "walk" && next !== "walk" && mine) player.pause();
    setTab(next);
    setSelected(null);
    setFollow(true);
    body.current?.scrollTo({ top: 0 });
    if (!desktop) window.scrollTo({ top: 0 });
  };

  const goToStop = useCallback(
    (key: string) => {
      const index = stops.findIndex((s) => s.key === key);
      setFollow(true);
      if (index < 0 || !walk?.track || status !== "playing") {
        setSelected(key);
        return;
      }
      setSelected(null);
      player.goToChapter(`stop:${index}`);
      player.play();
    },
    [stops, walk?.track, status],
  );
  const select = useCallback(
    (key: string) => {
      if (tab === "walk") goToStop(key);
      else setSelected((was) => (was === key ? null : key));
    },
    [tab, goToStop],
  );
  const interact = useCallback(() => setFollow(false), []);

  const switchKind = (next: WalkKind) => {
    if (next === kind) return;
    choose("overview");
    player.stop();
    rememberKind(next);
    replacePath(walkPath(area, next));
  };

  const toggle = () => {
    setTab("walk");
    setSelected(null);
    setFollow(true);
    player.toggle();
  };

  const padding = useMemo(
    () =>
      desktop
        ? {
            top: 64,
            right: 56,
            bottom: captionsOn && tab === "walk" ? 150 : 48,
            left: 56,
          }
        : { top: 48, right: 28, bottom: 16, left: 28 },
    [desktop, captionsOn, tab],
  );

  const captions = tab === "walk" && captionsOn && playing && !unstarted && (
    <Captions
      segment={segment}
      wordIndex={mine?.wordIndex ?? -1}
      speakerNote={null}
    />
  );
  const start = track && unstarted && (
    <button type="button" className="start-button" onClick={toggle}>
      <span className="start-icon">
        <PlayIcon size={30} />
      </span>
      Play the walk, {spokenLength(track.durationMs)}
    </button>
  );
  const failed = walk?.status === "failed";

  return (
    <main
      className="walk"
      style={{ "--dock": `${tab === "walk" ? dock.height : 0}px` } as object}
    >
      <header className="walk-head">
        <BackLink />
        <h1 className="rail-city">{area.name}</h1>
        <p className="city-facts">
          <span>{[area.city, area.country].filter(Boolean).join(", ")}</span>
          <span>
            <span className="sr-only">Local time </span>
            {localTime(area.timezone, now)}
          </span>
          {weather && sky && (
            <span className="inline-flex items-center gap-1">
              <WeatherGlyph icon={sky.icon} size={18} />
              {Math.round(weather.temperatureC)}° {sky.label.toLowerCase()}
            </span>
          )}
        </p>
        <KindSwitch kind={kind} onChange={switchKind} />
      </header>

      <div className="walk-map">
        <MapStage
          center={area.center}
          zoom={14.4}
          pins={shownPins}
          activePinKey={
            tab === "walk" && current >= 0
              ? (stops[current]?.key ?? null)
              : null
          }
          selectedPinKey={selected}
          route={route}
          camera={
            route
              ? null
              : { zoom: tab === "overview" && !desktop ? 13.2 : 14.4 }
          }
          follow={follow}
          onSelectPin={select}
          onUserInteract={interact}
          padding={padding}
        />
        <div className="walk-over">
          {!follow && (
            <button
              type="button"
              className="secondary-button walk-recentre"
              onClick={() => setFollow(true)}
            >
              Re-centre map
            </button>
          )}
          {desktop && tab === "walk" && start}
          {desktop && captions}
        </div>
      </div>

      <nav className="walk-tabs chapters" aria-label="About this area">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "true" : undefined}
            onClick={() => choose(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div ref={body} className="walk-body">
        {tab === "overview" && nearby && (
          <Overview
            area={area}
            nearby={nearby}
            kind={kind}
            selected={selected}
            onSelect={select}
            choose={choose}
          />
        )}
        {tab === "walk" && (
          <>
            {(problem || failed) && (
              <div className="notice wide" role="alert">
                <p>
                  {problem ??
                    (stops.length > 0
                      ? "The voice couldn’t be recorded. You can read the walk below."
                      : "This walk couldn’t be made. The free services behind it may be busy.")}
                </p>
                <button type="button" className="text-button" onClick={onRetry}>
                  Try again
                </button>
              </div>
            )}
            {!failed && !problem && walk?.status !== "ready" && (
              <Progress walk={walk} />
            )}
            {walk && stops.length > 0 && (
              <Stops
                walk={walk}
                current={current}
                selected={selected}
                onSelect={goToStop}
                follow={desktop && status === "playing"}
              />
            )}
            {nearby && nearby.areas.length > 0 && (
              <section className="walk-section">
                <h2>Walk somewhere nearby</h2>
                <ul className="areas">
                  {nearby.areas.map((other) => (
                    <li key={other.key}>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          player.stop();
                          navigate(
                            walkPath(
                              {
                                key: other.key,
                                name: other.name,
                                city: area.city || area.name,
                              },
                              kind,
                            ),
                          );
                        }}
                      >
                        {other.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        {tab === "ask" && (
          <AskPanel
            key={area.key}
            place={{ kind: "walk", key: area.key }}
            cityName={area.name}
            pins={pins}
            onShowPin={setSelected}
            suggestions={
              kind === "move"
                ? [
                    "Is it noisy at night?",
                    "What does a monthly transport pass cost?",
                    "Is it a good area for families?",
                    "Where is the nearest supermarket?",
                  ]
                : [
                    `Is ${area.name} safe at night?`,
                    "Where should I eat dinner tonight?",
                    "What’s on this week?",
                    "Will I need a coat tomorrow?",
                  ]
            }
          />
        )}
        {tab === "money" && <MoneyPanel area={area} kind={kind} />}
        {tab !== "walk" && tab !== "ask" && tab !== "money" && !nearby && (
          <p className="ask-progress" role="status">
            {!failed && !problem && (
              <span className="ask-pulse" aria-hidden="true" />
            )}
            {failed || problem ? (
              <>
                {problem ?? "The area survey is unavailable."}{" "}
                <button type="button" className="text-button" onClick={onRetry}>
                  Retry survey
                </button>
              </>
            ) : (
              "Reading the map"
            )}
          </p>
        )}
        {nearby && (
          <>
            {tab === "see" && (
              <SeePanel nearby={nearby} selected={selected} onSelect={select} />
            )}
            {tab === "eat" && (
              <EatPanel nearby={nearby} selected={selected} onSelect={select} />
            )}
            {tab === "groceries" && (
              <GroceriesPanel
                nearby={nearby}
                selected={selected}
                onSelect={select}
              />
            )}
            {tab === "transit" && (
              <TransitPanel
                area={area}
                nearby={nearby}
                selected={selected}
                onSelect={select}
              />
            )}
          </>
        )}
      </div>

      {tab === "walk" && playing && (
        <div ref={dockRef} className="walk-dock">
          {!desktop && captions}
          {/* On a phone the first tap is one big button, in thumb's reach. */}
          {!desktop && start}
          <div className="walk-controls" hidden={!desktop && Boolean(start)}>
            <Transport
              status={status}
              disabled={!mine}
              captionsOn={captionsOn}
              unit="stop"
              hasNext={spans.slice(1).some((s) => s.startMs > positionMs)}
              onToggle={toggle}
              onPrevious={() => {
                setFollow(true);
                player.previousChapter();
              }}
              onNext={() => {
                setFollow(true);
                player.nextChapter();
              }}
              onReplaySentence={() => player.replaySentence()}
              onCaptions={() => setCaptionsOn((on) => !on)}
            />
            <Scrubber
              spans={spans}
              positionMs={positionMs}
              durationMs={mine?.durationMs || playing.durationMs}
              label={(chapter) => stopLabel(stops, chapter)}
              onSeek={(ms) => {
                setFollow(true);
                player.seek(ms);
              }}
            />
          </div>
          {status === "error" && (
            <p className="ask-problem" role="alert">
              The audio couldn’t load.{" "}
              <button
                type="button"
                className="text-button"
                onClick={() => walk && loadWalk(area, walk, true)}
              >
                Try again
              </button>
            </p>
          )}
        </div>
      )}
    </main>
  );
}

function Stops({
  walk,
  current,
  selected,
  onSelect,
  follow,
}: {
  walk: WalkView;
  current: number;
  selected: string | null;
  onSelect: (key: string) => void;
  follow: boolean;
}) {
  const active = useRef<HTMLLIElement>(null);
  const picked = walk.stops.findIndex((s) => s.key === selected);
  const open = picked >= 0 ? picked : current;

  useEffect(() => {
    if (follow) active.current?.scrollIntoView({ block: "nearest" });
  }, [open, follow]);

  return (
    <>
      <p className="walk-opening">{walk.opening}</p>
      <ol className="stops">
        {walk.stops.map((stop, i) => (
          <li
            key={stop.key}
            ref={i === open ? active : undefined}
            data-open={i === open || undefined}
          >
            {i === open && stop.media && (
              <figure className="now-photo">
                <Photo asset={stop.media} eager />
                <PhotoCredit asset={stop.media} />
              </figure>
            )}
            <button
              type="button"
              className="stop"
              aria-current={i === current ? "step" : undefined}
              onClick={() => onSelect(stop.key)}
            >
              {i !== open && stop.media && (
                <span className="spot-photo">
                  <Photo asset={stop.media} small alt="" />
                </span>
              )}
              <span className="spot-text">
                <span className="spot-name">{stop.name}</span>
                <span className="fine">
                  {stop.what}
                  {i > 0 && `, ${minutesText(stop.minutesFromLast)}`}
                </span>
              </span>
            </button>
            <p className="stop-text">{stop.text}</p>
            <p className="spot-links fine">
              {stop.sources.map((source) => (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {source.publisher}
                  <span className="sr-only">: {source.title}</span>
                </a>
              ))}
            </p>
          </li>
        ))}
      </ol>
      <section className="walk-section">
        <h2>Before you go</h2>
        <p className="stop-text">{walk.closing}</p>
        <ClosingSources walk={walk} />
      </section>
    </>
  );
}

function ClosingSources({ walk }: { walk: WalkView }) {
  const last = walk.stops.length;
  const sources = (walk.track?.segments ?? [])
    .filter((s) => stopOf(s.chapter) === last)
    .flatMap((s) => s.sources);
  const unique = sources.filter(
    (s, i) => sources.findIndex((o) => o.url === s.url) === i,
  );
  if (unique.length === 0) return null;
  return (
    <p className="spot-links fine">
      {unique.map((source) => (
        <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
          {source.publisher}
          <span className="sr-only">: {source.title}</span>
        </a>
      ))}
    </p>
  );
}
