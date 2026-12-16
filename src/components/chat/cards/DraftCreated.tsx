// FR-10 result card for ToolDisplay kind "draft-created" (see @/lib/stream/types). Phase 4.
// A draft is never sent from here: the user reviews and sends it in Gmail.
import type { ToolDisplay } from "@/lib/stream/types";

export function DraftCreated({ to, subject, link }: Extract<ToolDisplay, { kind: "draft-created" }>) {
  return (
    <div>
      <p className="font-medium">{subject}</p>
      <p className="text-muted">{to.length ? `To ${to.join(", ")}` : "No recipients yet"} · draft, not sent</p>
      {link && (
        <a href={link} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
          Open in Gmail
        </a>
      )}
    </div>
  );
}