"use client";
// One tool call: a status line, plus the FR-10 result card when there is one.
import type { ToolDisplay } from "@/lib/stream/types";
import { EmailList } from "./cards/EmailList";
import { EmailView } from "./cards/EmailView";
import { EventList } from "./cards/EventList";
import { TaskList } from "./cards/TaskList";

export type ToolItem = {
  id: string;
  tool: string;
  status: "running" | "succeeded" | "failed";
  display: ToolDisplay | null;
  error?: string | null;
};

const LABELS: Record<string, string> = {
  list_events: "Calendar events",
  get_event: "Calendar event",
  search_events: "Calendar search",
  list_calendars: "Calendars",
  suggest_time: "Free time",
  search_threads: "Gmail search",
  get_thread: "Email thread",
  get_message: "Email",
  tasks_list: "Tasks",
};

export function ToolCard({ tool, status, display, error }: ToolItem) {
  const label = LABELS[tool] ?? tool;
  return (
    <div className="mb-2 whitespace-normal rounded-lg border p-3 text-sm">
      <p className="opacity-70">
        {status === "running" && `⏳ ${label}…`}
        {status === "succeeded" && `✓ ${label}`}
        {status === "failed" && `✗ ${label}: ${error ?? "failed"}`}
      </p>
      {display && (
        <div className="mt-2">
          <Card display={display} />
        </div>
      )}
    </div>
  );
}

function Card({ display }: { display: ToolDisplay }) {
  switch (display.kind) {
    case "events":
      return <EventList {...display} />;
    case "emails":
      return <EmailList {...display} />;
    case "email":
      return <EmailView {...display} />;
    case "tasks":
      return <TaskList {...display} />;
    default:
      return null; // write-tool cards: Phase 4
  }
}