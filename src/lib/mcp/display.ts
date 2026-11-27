import "server-only";
import type { ToolDisplay } from "../stream/types";

// Tool output (structuredContent) → ToolDisplay for the FR-10 cards. null = no card, just the status line. Phase 3.
// summarizeCall: the one-line text on an approval card. Phase 4.
// Every field is optional: this data comes from preview APIs, so a missing field must not crash the chat.
type When = { date?: string; dateTime?: string };
type GEvent = { summary?: string; start?: When; end?: When; location?: string; htmlLink?: string };
type GMessage = { id?: string; sender?: string; subject?: string; date?: string; snippet?: string; plaintextBody?: string };
type GTask = { id: string; title: string; due?: string; status: string };

const when = (w?: When) => w?.dateTime ?? w?.date ?? "";
const httpsOnly = (url?: string) => (url?.startsWith("https://") ? url : undefined); // never javascript: links

const event = (e: GEvent) => ({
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
      return { kind: "events", items: (o.events ?? []).map(event) };
    case "get_event":
      return { kind: "events", items: [event(o as GEvent)] };
    case "search_threads": // one row per thread: its newest message
      return { kind: "emails", items: (o.threads ?? []).flatMap((t) => (t.messages ?? []).slice(-1).map(email)) };
    case "get_thread":
      return { kind: "emails", items: (o.messages ?? []).map(email) };
    case "get_message": {
      const m = o as GMessage;
      const body = (m.plaintextBody ?? m.snippet ?? "").slice(0, 2000);
      return { kind: "email", from: m.sender ?? "", subject: m.subject || "(no subject)", body };
    }
    case "tasks_list":
      return { kind: "tasks", items: (o.tasks ?? []).map(task)};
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
  switch (tool) {
    case "tasks_create": {
      const due = text(input.due);
      return `Create the task "${text(input.title)}"${due ? `, due ${due}` : ""}`;
    }
    case "tasks_complete":
      return "Mark a task as completed";
    default:
      return `Run ${tool}`;
  }
}