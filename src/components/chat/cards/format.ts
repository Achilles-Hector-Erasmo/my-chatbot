// "2026-11-27" or "2026-11-27T14:00:00" (with or without Z/offset) → readable text.
// Time zone and locale are fixed, so the server and the browser render exactly the same text.
export function formatWhen(value: string): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const hasOffset = /T.*(Z|[+-]\d{2}:\d{2})$/.test(value);
  const date = new Date(dateOnly || hasOffset ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(!dateOnly && { hour: "numeric", minute: "2-digit" }),
    timeZone: hasOffset ? "Asia/Manila" : "UTC", // no offset = already local time, so show it as written
  }).format(date);
}