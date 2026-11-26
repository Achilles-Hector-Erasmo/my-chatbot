// FR-10 result card for ToolDisplay kind "events" (see @/lib/stream/types).
import type { ToolDisplay } from "@/lib/stream/types";
import { formatWhen } from "./format";

export function EventList({ items }: Extract<ToolDisplay, { kind: "events" }>) {
  if (items.length === 0) return <p className="opacity-60">No events.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((e, i) => (
        <li key={i}>
          <p className="font-medium">
            {e.link ? (
              <a href={e.link} target="_blank" rel="noreferrer" className="underline">
                {e.title}
              </a>
            ) : (
              e.title
            )}
          </p>
          <p className="opacity-70">
            {formatWhen(e.start)}
            {e.location && ` · ${e.location}`}
          </p>
        </li>
      ))}
    </ul>
  );
}