// FR-10 result card for ToolDisplay kind "tasks" (see @/lib/stream/types).
import type { ToolDisplay } from "@/lib/stream/types";
import { formatWhen } from "./format";

export function TaskList({ items }: Extract<ToolDisplay, { kind: "tasks" }>) {
  if (items.length === 0) return <p className="opacity-60">No tasks.</p>;
  return (
    <ul className="flex flex-col gap-1">
      {items.map((t) => (
        <li key={t.id}>
          {t.status === "completed" ? "☑" : "☐"} {t.title}
          {t.due && <span className="opacity-70"> · due {formatWhen(t.due)}</span>}
        </li>
      ))}
    </ul>
  );
}