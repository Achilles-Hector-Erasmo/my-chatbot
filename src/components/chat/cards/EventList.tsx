// FR-10 result card for ToolDisplay kind "events" (see @/lib/stream/types).
import type { ToolDisplay } from "@/lib/stream/types";
import { formatWhen } from "./format";
import { ShortList } from "./ShortList";

export function EventList({ items }: Extract<ToolDisplay, { kind: "events" }>) {
  if (items.length === 0) return <p className="text-neutral-500">No events.</p>;
  return (
    <ShortList
      items={items}
      className="flex flex-col gap-1.5"
      render={(e, i) => (
        <li key={i}>
          <p className="font-medium">
            {e.link ? (
              <a href={e.link} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                {e.title}
              </a>
            ) : (
              e.title
            )}
          </p>
          <p className="text-xs text-neutral-500">
            {formatWhen(e.start)}
            {e.location && ` · ${e.location}`}
          </p>
        </li>
      )}
    />
  );
}