// FR-10 result card for ToolDisplay kind "discord-posted" (see @/lib/stream/types). Phase 4f.
import type { ToolDisplay } from "@/lib/stream/types";
import { formatWhen } from "./format";

export function DiscordPosted({ channel, timestamp }: Extract<ToolDisplay, { kind: "discord-posted" }>) {
  return (
    <p>
      Posted in <span className="font-medium">#{channel}</span>
      {timestamp && <span className="opacity-70"> · {formatWhen(timestamp)}</span>}
    </p>
  );
}