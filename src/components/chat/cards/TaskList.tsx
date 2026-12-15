// FR-10 result card for ToolDisplay kind "tasks" (see @/lib/stream/types).
import type { ToolDisplay } from "@/lib/stream/types";
import { formatWhen } from "./format";
import { ShortList } from "./ShortList";

export function TaskList({ items }: Extract<ToolDisplay, { kind: "tasks" }>) {
  if (items.length === 0) return <p className="text-muted">No tasks.</p>;
  return (
    <ShortList
      items={items}
      render={(t) => (
        <li key={t.id} className={t.status === "completed" ? "text-muted" : undefined}>
          {t.status === "completed" ? "☑" : "☐"} {t.title}
          {t.due && <span className="text-muted"> · due {formatWhen(t.due)}</span>}
        </li>
      )}
    />
  );
}