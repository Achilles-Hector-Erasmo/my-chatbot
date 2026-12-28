// Words for tool calls: friendly names, the one-line status of a call, and who an approval affects.
// Pure, so it can be tested without a browser. Unknown tools show their raw name.
import type { toolCallStatus } from "@/lib/db/schema";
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
  tasks_update: "Update task",
  tasks_complete: "Complete task",
  tasks_delete: "Delete task",
  create_event: "Create event",
  update_event: "Update event",
  delete_event: "Delete event",
  respond_to_event: "Reply to invitation",
  create_draft: "Create Gmail draft",
  discord_post: "Discord post",
};

export const toolLabel = (tool: string) => LABELS[tool] ?? tool;

export type ToolLine = { icon: string; text: string; tone: "muted" | "error" };

/** A call cut off mid-run (time limit, lost connection): it may or may not have happened, so don't claim either. */
export const INTERRUPTED = "cut off before it finished. Check whether it ran.";

/** One short line per call. The user's own choices (Cancel, Stop, a new message) are not shown as errors. */
export function toolLine(status: "pending_approval" | "running" | "succeeded" | "failed", label: string, error?: string | null): ToolLine {
  if (status === "running") return { icon: "⏳", text: `${label}…`, tone: "muted" };
  if (status === "succeeded") return { icon: "✓", text: label, tone: "muted" };
  if (status === "pending_approval") return { icon: "…", text: `${label}: waiting for approval`, tone: "muted" };
  if (error === "Rejected.") return { icon: "–", text: `${label}: cancelled`, tone: "muted" }; // the API's word for Cancel
  if (error === "Stopped." || error?.startsWith("Skipped")) return { icon: "–", text: `${label}: ${error}`, tone: "muted" };
  if (error === INTERRUPTED) return { icon: "⚠", text: `${label}: ${error}`, tone: "error" }; // not ✗: it may have run
  return { icon: "✗", text: `${label}: ${error ?? "failed"}`, tone: "error" };
}

type SavedStatus = (typeof toolCallStatus.enumValues)[number];

/** A saved call that isn't waiting for approval → the card's status and error line (page load). */
export function savedToolState(status: SavedStatus, error?: string | null): { status: "succeeded" | "failed"; error?: string | null } {
  // Still "running": the request ended before the result was saved, so it may or may not have run. For up to ~45 s
  // after an approval (another tab, another device) it may also still be running; the words stay true either way.
  // "approved" is in the schema enum, but nothing writes it today.
  if (status === "running" || status === "approved") return { status: "failed", error: INTERRUPTED };
  return { status: status === "succeeded" ? "succeeded" : "failed", error };
}

/** The approval card's second line: whose stuff changes if the user approves. */
export function whoIsAffected(tool: string, risk: "low" | "high"): string {
  if (tool === "create_event") return risk === "high" ? "Your guests get an email invitation." : "Only your calendar.";
  if (tool === "update_event" || tool === "delete_event") return "Any guests may get an email."; // the call doesn't say if there are any
  if (tool === "respond_to_event") return "The organizer sees your reply and may get an email.";
  if (tool === "create_draft") return "Only you: it's saved as a draft, not sent.";
  if (tool === "discord_post") return "Everyone in the Discord channel will see it.";
  if (tool.startsWith("tasks_")) return "Only your Google Tasks.";
  return risk === "high" ? "This may affect other people." : "Only your account.";
}