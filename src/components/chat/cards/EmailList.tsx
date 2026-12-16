// FR-10 result card for ToolDisplay kind "emails" (see @/lib/stream/types).
import type { ToolDisplay } from "@/lib/stream/types";
import { formatWhen } from "./format";
import { ShortList } from "./ShortList";

export function EmailList({ items }: Extract<ToolDisplay, { kind: "emails" }>) {
  if (items.length === 0) return <p className="text-muted">No emails.</p>;
  return (
    <ShortList
      items={items}
      className="flex flex-col gap-1.5"
      render={(m, i) => (
        <li key={i}>
          <p className="font-medium">{m.subject}</p>
          <p className="text-xs text-muted">
            {m.from}
            {m.date && ` · ${formatWhen(m.date)}`}
          </p>
        </li>
      )}
    />
  );
}