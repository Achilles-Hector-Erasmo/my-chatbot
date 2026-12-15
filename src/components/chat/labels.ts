// Words for tool calls: friendly names, the one-line status of a call, and who an approcal affects.
// Pure, so it can be tested without a browser. Unknown tools show their raw name.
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

export const toolLabel = (tool: string) => LABELS[tool] ?? tool;

export type ToolLine = { icon: string; text: string; tone: "muted" | "error" };

/** One short line per call. The user's own choices (Cancel, Stop, a new message) are not shown as errors. */
export function toolLine(status: "pending_approval" | "running" | "succeeded" | "failed", label: string, error?: string | null): ToolLine {
  if (status === "running") return { icon: "⏳", text: `${label}…`, tone: "muted" };
  if (status === "succeeded") return { icon: "✓", text: label, tone: "muted" };
  if (status === "pending_approval") return { icon: "…", text: `${label}: waiting for approval`, tone: "muted" };
  if (error === "Rejected.") return { icon: "–", text: `${label}: cancelled`, tone: "muted" }; // the API's word for Cancel
  if (error === "Stopped." || error?.startsWith("Skipped")) return { icon: "–", text: `${label}: ${error}`, tone: "muted" };
  return { icon: "✗", text: `${label}: ${error ?? "failed"}`, tone: "error" };
}

/** The approval card's second line: whose stuff changes if the user approves. */
export function whoIsAffected(tool: string, risk: "low" | "high"): string {
  if (tool === "create_event") return risk === "high" ? "Your guests get an email invitation." : "Only your calendar.";
  if (tool === "create_draft") return "Only you: it's saved as a draft, not sent.";
  if (tool === "discord_post") return "Everyone in the Discord channel will see it.";
  if (tool.startsWith("tasks_")) return "Only your Google Tasks.";
  return risk === "high" ? "This may affect other people." : "Only your account.";
}