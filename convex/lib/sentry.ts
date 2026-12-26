/** The smallest possible Sentry client: one event envelope, no personal data. */

export function sentryEnvelope(
  dsn: string,
  event: { message: string; tags: Record<string, string> },
  eventId: string,
  sentAt: string,
): { url: string; headers: Record<string, string>; body: string } {
  const { protocol, username, host, pathname } = new URL(dsn);
  const projectId = pathname.replace(/^\/|\/$/g, "");
  if (!username || !projectId) throw new Error("SENTRY_DSN is malformed");

  const payload = {
    event_id: eventId,
    timestamp: sentAt,
    platform: "javascript",
    level: "error",
    logger: "city-daily.pipeline",
    message: { formatted: event.message },
    tags: event.tags,
  };
  return {
    url: `${protocol}//${host}/api/${projectId}/envelope/`,
    headers: {
      "Content-Type": "application/x-sentry-envelope",
      "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${username}, sentry_client=city-daily/1.0`,
    },
    body: [{ event_id: eventId, sent_at: sentAt }, { type: "event" }, payload]
      .map((part) => JSON.stringify(part))
      .join("\n"),
  };
}
