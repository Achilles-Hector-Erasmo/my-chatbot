// FR-10 result card for ToolDisplay kind "emails" (see @/lib/stream/types).
import type { ToolDisplay } from "@/lib/stream/types";
import { formatWhen } from "./format";

export function EmailList({ items }: Extract<ToolDisplay, { kind: "emails" }>) {
  if (items.length === 0) return <p className="opacity-60">No emails.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((m, i) => (
        <li key={i}>
          <p className="font-medium">{m.subject}</p>
          <p className="opacity-70">
            {m.from}
            {m.date && ` · ${formatWhen(m.date)}`}
          </p>
        </li>
      ))}
    </ul>
  );
}