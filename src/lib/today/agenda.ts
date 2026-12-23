// The home screen's task groups. Pure (no clock, no Google), so the tests can pick the date and the tasks.
// Dates are YYYY-MM-DD strings, which sort in date order.

/** The home screen looks this many days ahead, not counting today. */
export const UPCOMING_DAYS = 7;

type Task = { due?: string; status: string };
export type TaskGroups<T> = { overdue: T[]; today: T[]; upcoming: T[] };

/** "2026-12-30" + 3 → "2027-01-02". Counted in UTC, where every day has 24 hours. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** When the last upcoming day ends: midnight in Manila (UTC+8 all year) after day `days`. */
export const endOfUpcoming = (today: string, days = UPCOMING_DAYS): Date =>
  new Date(`${addDays(today, days + 1)}T00:00:00+08:00`);

/** Open tasks that are overdue, due today, or due in the next `days` days, earliest first. Undated tasks are left out. */
export function groupTasks<T extends Task>(tasks: T[], today: string, days = UPCOMING_DAYS): TaskGroups<T> {
  const last = addDays(today, days);
  const groups: TaskGroups<T> = { overdue: [], today: [], upcoming: [] };
  const dueDate = (t: T) => t.due?.slice(0, 10) ?? ""; // Google sends "2026-12-16T00:00:00.000Z", but only the date counts

  const open = tasks.filter((t) => t.due && t.status !== "completed");
  for (const task of open.sort((a, b) => dueDate(a).localeCompare(dueDate(b)))) {
    const due = dueDate(task);
    if (due < today) groups.overdue.push(task);
    else if (due === today) groups.today.push(task);
    else if (due <= last) groups.upcoming.push(task);
  }
  return groups;
}
