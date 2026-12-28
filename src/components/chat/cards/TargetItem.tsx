// Card for ToolDisplay kind "target": the item of a call that has no result card (cancelled, failed, cut off, or a delete).
import type { ToolDisplay } from "@/lib/stream/types";
import { targetWhen } from "./format";

export function TargetItem(target: Extract<ToolDisplay, { kind: "target" }>) {
  const when = targetWhen(target);
  return (
    <p>
      {target.title}
      {when && <span className="text-muted"> · {when}</span>}
    </p>
  );
}
