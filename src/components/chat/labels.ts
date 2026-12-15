// Friendly tool names, for tool cards and the "Running: …" status. Unknown tools show their raw name.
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