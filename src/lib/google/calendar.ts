import "server-only";
import { toEvent, type GEvent } from "../mcp/display";

// Reads the user's main calendar over the Calendar REST API (plain fetch). Only the home screen uses it:
// the chat goes through Google's Calendar MCP. The calendar.events scope from sign-in is enough.
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

/** Events that end after `from` and start before `to`, earliest first (at most 20).
 *  Throws when Google refuses; the message names the HTTP status. */
export async function listEvents(token: string, from: Date, to: Date) {
  const url = new URL(EVENTS_URL);
  url.searchParams.set("timeMin", from.toISOString());
  url.searchParams.set("timeMax", to.toISOString());
  url.searchParams.set("singleEvents", "true"); // a weekly class = one event per week; orderBy=startTime needs it
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("maxResults", "20");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google Calendar returned HTTP ${res.status}.`);
  const { items = [] } = (await res.json()) as { items?: GEvent[] };
  return items.map(toEvent);
}
