import "server-only";
import { formatWhen, targetWhen } from "@/components/chat/cards/format";
import type { ToolDisplay } from "../stream/types";
import { visibleText } from "../title";

// Tool output (structuredContent) → ToolDisplay for the FR-10 cards. null = no card, just the status line. Phase 3.
// summarizeCall: the one-line text on an approval card. Phase 4 (tasks: 4c, calendar event + Gmail draft: 4e, Discord: 4f).
// Every field is optional: this data comes from preview APIs, so a missing field must not crash the chat.
type When = { date?: string; dateTime?: string };
export type GEvent = { id?: string; summary?: string; start?: When; end?: When; location?: string; htmlLink?: string };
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
    case "update_event":
    case "respond_to_event": // the changed event; without one, the card keeps naming the item (target.ts)
      return (o as GEvent).id ? { kind: "events", items: [toEvent(o as GEvent)] } : null;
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
    case "tasks_update":
    case "tasks_complete": // the changed task, in the same card as tasks_list
      return o.task ? { kind: "tasks", items: [task(o.task)] } : null;
    default:
      // list_calendars, suggest_time: the model's answer is enough.
      // delete_event, tasks_delete: never a result card, even if the output holds the event. A deleted item must not look alive.
      return null;
  }
}

/** What will happen if the user approves. The input comes from Gemini, so it is only shown, never trusted.
 *  display: the item the call changes (target.ts), or nothing for other tools and for calls saved before S3. */
export function summarizeCall(tool: string, input: Record<string, unknown>, display?: ToolDisplay | null): string {
  const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 200) : "");
  const time = (value: unknown) => text(value).replace("T", " ").slice(0, 16); // "2026-12-02T14:00:00" → "2026-12-02 14:00"
  // Email addresses from ["a@x.com"] or [{ email: "a@x.com" }]; anything else is skipped.
  const emails = (value: unknown) =>
    (Array.isArray(value) ? value : []).map((v) => text(typeof v === "string" ? v : v?.email)).filter(Boolean);
  const people = (list: string[]) =>
    list.length <= 3 ? list.join(", ") : `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`;

  const target = display?.kind === "target" ? display : null;
  const date = target ? targetWhen(target) : "";
  const named = target && target.title !== null ? `"${target.title}"${date && ` (${date})`}` : null;
  const event = !named ? "an event" : target?.series ? `every occurrence of ${named}` : `the event ${named}`;
  const task = named ? `the task ${named}` : "a task";
  const lost = target && !named ? `It couldn't be looked up, so check the id under "Exact details".` : "";
  const withLost = (sentence: string) => (lost ? `${sentence}. ${lost}` : sentence);

  // The model's text without invisible characters. "" when nothing can be shown; "…" when it was cut.
  const shown = (value: unknown) => {
    const letters = Array.from(typeof value === "string" ? visibleText(value) : ""); // never cuts an emoji's code point in half
    return letters.length > 200 ? `${letters.slice(0, 200).join("").trimEnd()}…` : letters.join("");
  };
  // Each field of an edit in words. A field that can't be shown (these give "", or it isn't listed) counts as "other details".
  const quoted = (name: string) => (value: unknown) => (shown(value) || value === "" ? `${name} "${shown(value)}"` : ""); // "" clears a field
  const at = (name: string) => (value: unknown) => (shown(value) ? `${name} ${formatWhen(shown(value), true)}` : "");
  const guests = (verb: string) => (value: unknown) =>
    Array.isArray(value) && value.length
      ? `${verb} ${people(value.map((v) => shown(typeof v === "string" ? v : v?.email) || "(unknown guest)"))}`
      : "";
  const edit = (item: string, fields: Record<string, (value: unknown) => string>, notChanges: string[]) => {
    const changed = Object.keys(input).filter((key) => input[key] !== undefined && !notChanges.includes(key));
    const words = Object.keys(fields).flatMap((key) => (changed.includes(key) ? fields[key](input[key]) || [] : []));
    if (words.length < changed.length) words.push("other details");
    return withLost(`Change ${item}${words.length ? `: ${words.join(", ")}` : ""}`);
  };

  switch (tool) {
    case "tasks_create": {
      const due = text(input.due);
      return `Create the task "${text(input.title)}"${due ? `, due ${due}` : ""}`;
    }
    case "tasks_complete":
      return withLost(`Mark ${named ?? "a task"} as completed`);
    case "tasks_update":
      return edit(task, { title: quoted("title"), due: at("due"), notes: quoted("notes") }, ["taskId"]);
    case "tasks_delete":
      return `Delete ${task}. ${lost && `${lost} `}This can't be undone.`;
    case "update_event":
      return edit(
        event,
        {
          summary: quoted("title"),
          startTime: at("starts"),
          endTime: at("ends"),
          allDay: (value) => (value === true ? "all day" : ""),
          timeZone: quoted("time zone"),
          location: quoted("location"),
          description: quoted("description"),
          addedAttendees: guests("adds"),
          addedAttendeeEmails: guests("adds"),
          removedAttendeeEmails: guests("removes"),
        },
        ["eventId", "calendarId", "notificationLevel"], // which event, and who gets an email about it
      );
    case "delete_event":
      return withLost(`Delete ${event}`);
    case "respond_to_event": {
      const answer = shown(input.responseStatus);
      const comment = shown(input.responseComment); // the organizer reads it, so mention it even when it can't be shown
      const hidden = !comment && input.responseComment !== undefined && input.responseComment !== "";
      const withComment = hidden ? ", with a comment" : comment && `, with the comment "${comment}"`;
      const to = target?.series ? event : (named ?? event);
      return withLost(`Reply${answer && ` "${answer}"`} to ${to}${withComment}`);
    }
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