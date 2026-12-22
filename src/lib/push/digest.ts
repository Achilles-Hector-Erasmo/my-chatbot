// The daily reminder: tasks → counts → notification text.
// Pure on purpose (no clock, no Google, no database), so the tests can pick the date and the tasks.

type Task = { due?: string; status: string }; // fits both Google's raw tasks and the trimmed ones from tasks_list
type Counts = { dueToday: number; overdue: number };

/** The most tasks one reminder looks at. The cron route must fetch with the same limit. */
export const MAX_TASKS = 30;

/** The date in the given time zone, as YYYY-MM-DD. Manila by default: the app stores no time zone per user. */
export function todayIn(now: Date, timeZone = "Asia/Manila"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now); // en-CA writes dates as YYYY-MM-DD
}

/** Counts the open tasks due on `today` (YYYY-MM-DD) and the ones due before it. */
export function countDue(tasks: Task[], today: string): Counts {
  const counts = { dueToday: 0, overdue: 0 };
  for (const { due, status } of tasks) {
    if (!due || status === "completed") continue;
    const date = due.slice(0, 10); // Google sends "2026-12-16T00:00:00.000Z", but only the date counts
    if (date === today) counts.dueToday++;
    else if (date < today) counts.overdue++; // YYYY-MM-DD strings sort in date order
  }
  return counts;
}

/** The notification text, or null when there is nothing to send. Counts only: task titles must not go through the push service. */
export function digestText({ dueToday, overdue }: Counts): string | null {
  if (dueToday === 0 && overdue === 0) return null;
  if (dueToday + overdue >= MAX_TASKS) return `${MAX_TASKS}+ tasks due or overdue. Tap to plan your day.`;
  const tasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;
  const summary =
    dueToday === 0 ? `${tasks(overdue)} overdue` : `${tasks(dueToday)} due today${overdue > 0 ? `, ${overdue} overdue` : ""}`;
  return `${summary}. Tap to plan your day.`;
}
