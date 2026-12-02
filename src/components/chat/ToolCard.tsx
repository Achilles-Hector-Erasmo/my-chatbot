"use client";
// One tool call: a status line, plus the FR-10 result card when there is one.
// Phase 4: a call that waits for approval shows the ConfirmCard instead.
import type { ToolDisplay } from "@/lib/stream/types";
import { EmailList } from "./cards/EmailList";
import { EmailView } from "./cards/EmailView";
import { EventList } from "./cards/EventList";
import { TaskList } from "./cards/TaskList";
import { DraftCreated } from "./cards/DraftCreated";
import { DiscordPosted } from "./cards/DiscordPosted";
import { ConfirmCard, type Decision } from "./ConfirmCard";

export type ToolItem = {
  id: string;
  tool: string;
  status: "pending_approval" | "running" | "succeeded" | "failed";
  display: ToolDisplay | null;
  error?: string | null;
  approval?: { risk: "low" | "high"; summary: string; input: unknown }; // only while pending_approval
};

type Props = ToolItem & { busy: boolean; onDecide: (decision: Decision) => void };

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
  tasks_create: "Create task",
  tasks_complete: "Complete task",
  create_event: "Create event",
  create_draft: "Create Gmail draft",
  discord_post: "Discord post",
};

export function ToolCard({ tool, status, display, error, approval, busy, onDecide }: Props) {
  const label = LABELS[tool] ?? tool;
  if (status === "pending_approval" && approval) {
    return <ConfirmCard label={label} {...approval} disabled={busy} onDecide={onDecide} />;
  }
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
    case "draft-created":
      return <DraftCreated {...display} />;
    case "discord-posted":
      return <DiscordPosted {...display} />;
    default:
      return null; // a kind added later if needed, pref before its card exists
  }
}