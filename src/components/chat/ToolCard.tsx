"use client";
// One tool call: a single quiet status line, or a small card with a header line when there is a FR-10 result.
// Phase 4: a call that waits for approval shows the ConfirmCard instead.
import type { ToolDisplay } from "@/lib/stream/types";
import { EmailList } from "./cards/EmailList";
import { EmailView } from "./cards/EmailView";
import { EventList } from "./cards/EventList";
import { TaskList } from "./cards/TaskList";
import { DraftCreated } from "./cards/DraftCreated";
import { DiscordPosted } from "./cards/DiscordPosted";
import { TargetItem } from "./cards/TargetItem";
import { duplicateWarning } from "./cards/format";
import { ConfirmCard, type Decision } from "./ConfirmCard";
import { toolLabel, toolLine } from "./labels";

export type ToolItem = {
  id: string;
  tool: string;
  status: "pending_approval" | "running" | "succeeded" | "failed";
  display: ToolDisplay | null;
  error?: string | null;
  approval?: { risk: "low" | "high"; summary: string; input: unknown }; // only while pending_approval
};

type Props = ToolItem & { busy: boolean; onDecide: (decision: Decision) => void };

export function ToolCard({ tool, status, display, error, approval, busy, onDecide }: Props) {
  const label = toolLabel(tool);
  const duplicate = display?.kind === "duplicate" ? display : null;
  if (status === "pending_approval" && approval) {
    const warning = duplicate ? duplicateWarning(duplicate) : undefined;
    return <ConfirmCard tool={tool} label={label} {...approval} warning={warning} disabled={busy} onDecide={onDecide} />;
  }

  const line = toolLine(status, label, error);
  const header = (
    <p
      className={`text-xs ${line.tone === "error" ? "text-danger" : "text-muted"} ${
        status === "running" ? "motion-safe:animate-pulse" : ""
      }`}
    >
      {line.icon} {line.text}
    </p>
  );
  const nameless = display?.kind === "target" && display.title === null; // the lookup failed: nothing to name
  // After the decision a duplicate has nothing to show either: the call wasn't about the old tasks.
  if (!display || nameless || duplicate) return <div className="mb-1">{header}</div>;

  return (
    <div className="mb-2 rounded-lg border bg-surface text-sm">
      <div className="border-b px-3 py-1.5">{header}</div>
      <div className="px-3 py-2">
        <Card display={display} />
      </div>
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
    case "target":
      return <TargetItem {...display} />;
    default:
      return null; // a kind added later if needed, pref before its card exists
  }
}