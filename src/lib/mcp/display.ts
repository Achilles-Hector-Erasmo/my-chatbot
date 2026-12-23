import "server-only";
import type { ToolDisplay } from "../stream/types";

// Tool output (structuredContent) → ToolDisplay for the FR-10 cards. null = no card, just the status line. Phase 3.
// summarizeCall: the one-line text on an approval card. Phase 4 (tasks: 4c, calendar event + Gmail draft: 4e, Discord: 4f).
// Every field is optional: this data comes from preview APIs, so a missing field must not crash the chat.
type When = { date?: string; dateTime?: string };
export type GEvent = { summary?: string; start?: When; end?: When; location?: string; htmlLink?: string };
type GMessage = { id?: string; sender?: string; subject?: string; date?: string; snippet?: string; plaintextBody?: string };
type GTask = { id: string; title: string; due?: string; status: string };
type GDraft = { toRecipients?: string[]; subject?: string; viewUrl?: string };
type Post = { channel?: string; messageId?: string; timestamp?: string }; // from our own discord.ts

const when = (w?: When) => w?.dateTime ?? w?.date ?? "";
const httpsOnly = (url?: string) => (url?.startsWith("https://") ? url : undefined); // never javascript: links

/** One Google Calendar event → an "events" item. The MCP server and the REST API use the same field names. */
export const toEvent = (e: GEvent) => ({
  title: e.summary || "(no title)",
  start: when(e.start),
  end: when(e.end),
  location: e.location,
  link: httpsOnly(e.htmlLink),
});

const task = ({ id, title, due, status }: GTask) => ({ id, title, due, status });

const email = (m: GMessage) => ({
  id: m.id ?? "",
  from: m.sender ?? "",
  subject: m.subject || "(no subject)",
  date: m.date ?? "",
});

export function toDisplay(tool: string, output: unknown): ToolDisplay | null {
  const o = (output ?? {}) as { events?: GEvent[]; threads?: { messages?: GMessage[] }[]; messages?: GMessage[]; tasks?: GTask[]; task?: GTask };
  switch (tool) {
    case "list_events":
    case "search_events":
      return { kind: "events", items: (o.events ?? []).map(toEvent) };
    case "get_event":
    case "create_event": // the new event, in the same card as list_events
      return { kind: "events", items: [toEvent(o as GEvent)] };
    case "search_threads": // one row per thread: its newest message
      return { kind: "emails", items: (o.threads ?? []).flatMap((t) => (t.messages ?? []).slice(-1).map(email)) };
    case "get_thread":
      return { kind: "emails", items: (o.messages ?? []).map(email) };
    case "get_message": {
      const m = o as GMessage;
      const body = (m.plaintextBody ?? m.snippet ?? "").slice(0, 2000);
      return { kind: "email", from: m.sender ?? "", subject: m.subject || "(no subject)", body };
    }
    case "create_draft": {
      const d = o as GDraft;
      return { kind: "draft-created", to: d.toRecipients ?? [], subject: d.subject || "(no subject)", link: httpsOnly(d.viewUrl) };
    }
    case "discord_post": {
      const p = o as Post;
      return { kind: "discord-posted", channel: p.channel ?? "", messageId: p.messageId ?? "", timestamp: p.timestamp ?? "" };
    }
    case "tasks_list":
      return { kind: "tasks", items: (o.tasks ?? []).map(task) };
    case "tasks_create":
    case "tasks_complete": // the changed task, in the same card as tasks_list
      return o.task ? { kind: "tasks", items: [task(o.task)] } : null;
    default:
      return null; // list_calendars, suggest_time: the model's answer is enough
  }
}

/** What will happen if the user approves. The input comes from Gemini, so it is only shown, never trusted. */
export function summarizeCall(tool: string, input: Record<string, unknown>): string {
  const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 200) : "");
  const time = (value: unknown) => text(value).replace("T", " ").slice(0, 16); // "2026-12-02T14:00:00" → "2026-12-02 14:00"
  // Email addresses from ["a@x.com"] or [{ email: "a@x.com" }]; anything else is skipped.
  const emails = (value: unknown) =>
    (Array.isArray(value) ? value : []).map((v) => text(typeof v === "string" ? v : v?.email)).filter(Boolean);
  const people = (list: string[]) =>
    list.length <= 3 ? list.join(", ") : `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`;

  switch (tool) {
    case "tasks_create": {
      const due = text(input.due);
      return `Create the task "${text(input.title)}"${due ? `, due ${due}` : ""}`;
    }
    case "tasks_complete":
      return "Mark a task as completed";
    case "create_event": {
      // Guests are what make an event high risk (they get an invitation email), so name them.
      const guests = [...emails(input.attendees), ...emails(input.attendeeEmails)];
      const event = `Create the event "${text(input.summary)}", ${time(input.startTime)} to ${time(input.endTime)}`;
      return guests.length ? `${event}, and invite ${people(guests)}` : event;
    }
    case "create_draft": {
      const to = emails(input.to);
      return `Create a Gmail draft${to.length ? ` to ${people(to)}` : ""}: "${text(input.subject) || "(no subject)"}" (not sent)`;
    }
    case "discord_post": // the full text is under "Exact details" on the card
      return `Post in #${text(input.channel)} on Discord: "${text(input.text)}"`;
    default:
      return `Run ${tool}`;
  }
}