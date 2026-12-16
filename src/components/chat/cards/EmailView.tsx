// FR-10 result card for ToolDisplay kind "email" (see @/lib/stream/types).
import type { ToolDisplay } from "@/lib/stream/types";

export function EmailView({ from, subject, body }: Extract<ToolDisplay, { kind: "email" }>) {
  return (
    <div>
      <p className="font-medium">{subject}</p>
      <p className="text-muted">{from}</p>
      <p className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap break-words">{body}</p>
    </div>
  );
}