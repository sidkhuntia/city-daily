import { useAction, useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  MAX_QUESTION,
  placeKey,
  type AskPlace,
  type Question,
} from "../../../shared/ask";
import { listen } from "../../lib/listen";
import { sessionId } from "../../lib/session";
import { player } from "../../player/player";
import { MicIcon, StopIcon } from "../Icons";

interface Props {
  place: AskPlace;
  cityName: string;
  /** Places on the map an answer can point to. */
  pins?: { key: string; name: string }[];
  onShowPin?: (key: string) => void;
  /** First questions to offer. */
  suggestions?: string[];
}

const usual = (city: string) => [
  "Is anything closed or disrupted today?",
  `How do I get into ${city} from the airport?`,
  "What’s on this week?",
  "Will I need a coat tomorrow?",
];

const PENDING = {
  searching: "Searching the web",
  writing: "Writing the answer",
};

export function AskPanel({
  place,
  cityName,
  pins = [],
  onShowPin,
  suggestions = usual(cityName),
}: Props) {
  const session = sessionId();
  const thread = useQuery(api.ask.thread, {
    sessionId: session,
    placeKey: placeKey(place),
  });
  const ask = useMutation(api.ask.ask);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [voice, setVoice] = useState<"off" | "starting" | "listening">("off");
  const getToken = useAction(api.voice.token);
  const stopListening = useRef<(() => void) | null>(null);
  const latest = useRef<HTMLElement>(null);

  const last = thread?.[thread.length - 1];
  const busy =
    sending || last?.status === "searching" || last?.status === "writing";

  // Bring a new question, then its answer, into view.
  useEffect(() => {
    latest.current?.scrollIntoView({ block: "nearest" });
  }, [last?.id, last?.status]);

  // Closing the panel must also close the microphone.
  useEffect(() => () => stopListening.current?.(), []);

  const send = async (text: string) => {
    if (busy || text.trim().length < 3) return;
    setSending(true);
    setProblem(null);
    try {
      await ask({ sessionId: session, place, text });
      setDraft("");
    } catch (error) {
      setProblem(
        error instanceof ConvexError
          ? String(error.data)
          : "That didn’t send. Check your connection and try again.",
      );
    } finally {
      setSending(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const speak = async () => {
    if (voice === "listening") return stopListening.current?.();
    setVoice("starting");
    setProblem(null);
    player.pause();
    try {
      stopListening.current = await listen({
        getToken: () => getToken({ sessionId: session }),
        keyterms: [cityName, ...pins.map((pin) => pin.name)],
        onText: setDraft,
        onDone: (text) => {
          stopListening.current = null;
          setVoice("off");
          if (text) void send(text);
        },
      });
      setVoice("listening");
    } catch (error) {
      setVoice("off");
      setProblem(
        error instanceof ConvexError
          ? String(error.data)
          : "The microphone isn’t available. Type your question instead.",
      );
    }
  };

  const next =
    thread?.length === 0
      ? suggestions
      : last?.status === "answered"
        ? last.followUps
        : [];

  return (
    <div className="ask">
      {thread?.length === 0 && (
        <p className="ask-intro">
          Ask about transport, closures, weather, food or anything else. The
          answer comes from pages searched just now. Your question goes to a
          search service and an AI model, so leave out personal details.
        </p>
      )}
      <div className="ask-thread" role="log">
        {thread?.map((question, i) => (
          <article
            key={question.id}
            className="ask-turn"
            ref={i === thread.length - 1 ? latest : undefined}
          >
            <h3 className="ask-question">{question.text}</h3>
            <Answer
              question={question}
              pins={pins}
              onShowPin={onShowPin}
              onRetry={() => void send(question.text)}
            />
          </article>
        ))}
      </div>
      {next.length > 0 && !busy && (
        <ul className="ask-next" aria-label="Questions you could ask">
          {next.map((text) => (
            <li key={text}>
              <button type="button" onClick={() => void send(text)}>
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="ask-form" onSubmit={submit}>
        {problem && (
          <p className="ask-problem" role="alert">
            {problem}
          </p>
        )}
        <div className="ask-row">
          <input
            type="text"
            value={draft}
            maxLength={MAX_QUESTION}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={
              voice === "listening" ? "Listening" : `Ask about ${cityName}`
            }
            aria-label={`Your question about ${cityName}`}
            enterKeyHint="send"
          />
          <button
            type="button"
            className="icon-button ask-mic"
            aria-pressed={voice === "listening"}
            aria-label={
              voice === "listening" ? "Stop and send" : "Speak your question"
            }
            title="Speak your question"
            disabled={voice === "starting" || (busy && voice === "off")}
            onClick={() => void speak()}
          >
            {voice === "listening" ? <StopIcon /> : <MicIcon />}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={busy || draft.trim().length < 3}
          >
            Ask
          </button>
        </div>
      </form>
    </div>
  );
}

function Answer({
  question,
  pins,
  onShowPin,
  onRetry,
}: {
  question: Question;
  pins: { key: string; name: string }[];
  onShowPin?: (key: string) => void;
  onRetry: () => void;
}) {
  if (question.status === "searching" || question.status === "writing") {
    return (
      <p className="ask-progress" role="status">
        <span className="ask-pulse" aria-hidden="true" />
        {PENDING[question.status]}
      </p>
    );
  }
  if (question.status === "failed") {
    return (
      <p className="ask-answer">
        I couldn’t answer that just now.{" "}
        <button type="button" className="text-button" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  }
  const shown = onShowPin
    ? pins.filter((pin) => question.pinKeys.includes(pin.key))
    : [];
  return (
    <>
      <p className="ask-answer">{question.answer}</p>
      <HearIt question={question} />
      {question.unchecked.length > 0 && (
        <p className="ask-warning">
          Not found in the sources: {question.unchecked.join(", ")}. Check
          before relying on it.
        </p>
      )}
      {shown.length > 0 && (
        <div className="ask-pins">
          {shown.map((pin) => (
            <button
              key={pin.key}
              type="button"
              className="secondary-button"
              onClick={() => onShowPin?.(pin.key)}
            >
              Show {pin.name}
            </button>
          ))}
        </div>
      )}
      {question.sources.length > 0 && (
        <ul className="ask-sources" aria-label="Sources">
          {question.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.title}
              </a>
              <span>{source.publisher}</span>
            </li>
          ))}
        </ul>
      )}
      {!question.searched && (
        <p className="fine">
          Answered from the guide, without a new web search.
        </p>
      )}
    </>
  );
}

/** The same host who reads the briefing reads the answer. */
function HearIt({ question }: { question: Question }) {
  const speak = useAction(api.answer.speak.speak);
  const [asked, setAsked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const hear = async () => {
    setAsked(true);
    setProblem(null);
    player.pause();
    try {
      await speak({
        sessionId: sessionId(),
        questionId: question.id as Id<"questions">,
      });
    } catch (error) {
      setAsked(false);
      setProblem(
        error instanceof ConvexError
          ? String(error.data)
          : "The audio didn’t load. Try again.",
      );
    }
  };

  if (question.speechUrl) {
    return (
      <audio
        className="ask-audio"
        src={question.speechUrl}
        controls
        autoPlay={asked}
        onPlay={() => player.pause()}
      />
    );
  }
  return (
    <>
      <button
        type="button"
        className="text-button ask-hear"
        disabled={asked}
        onClick={() => void hear()}
      >
        {asked ? "Preparing the audio" : "Hear the answer"}
      </button>
      {problem && (
        <p className="ask-problem" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
