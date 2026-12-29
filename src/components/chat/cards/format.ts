import type { ToolDisplay } from "@/lib/stream/types";

// "2026-11-27" or "2026-11-27T14:00:00" (with or without Z/offset) → readable text.
// Time zone and locale are fixed, so the server and the browser render exactly the same text.
// withYear: for approval cards, where a wrong year must be visible.
export function formatWhen(value: string, withYear = false): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const hasOffset = /T.*(Z|[+-]\d{2}:\d{2})$/.test(value);
  const date = new Date(dateOnly || hasOffset ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(withYear && { year: "numeric" }),
    ...(!dateOnly && { hour: "numeric", minute: "2-digit" }),
    timeZone: hasOffset ? "Asia/Manila" : "UTC", // no offset = already local time, so show it as written
  }).format(date);
}

/** When the item on an approval card is: "Tue, Dec 29, 2026, 2:00 PM", "due Wed, Dec 30, 2026", or "" without a date. */
export function targetWhen({ item, when, series }: Extract<ToolDisplay, { kind: "target" }>): string {
  if (!when) return "";
  const date = formatWhen(when, true);
  if (item === "task") return `due ${date}`;
  return series ? `first on ${date}` : date; // for a whole series, Google gives the date of its first event
}

/** The warning on the card for a new task (C14): "You already have an open task with this name (due Wed, Dec 30, 2026)." */
export function duplicateWarning({ count, due }: Extract<ToolDisplay, { kind: "duplicate" }>): string {
  const date = due ? formatWhen(due, true) : "";
  if (count === 1) return `You already have an open task with this name${date && ` (due ${date})`}.`;
  return `You already have ${count} open tasks with this name${date && ` (earliest due ${date})`}.`;
}