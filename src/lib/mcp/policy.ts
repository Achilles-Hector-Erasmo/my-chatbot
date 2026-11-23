// Risk policy, plan §5.4. Pure functions → unit-test every row × 3 modes (add vitest, then policy.test.ts beside this file).
// Phase 4.
import type { toolRisk } from "@/lib/db/schema";

export type ApprovalMode = "ask" | "smart" | "allow_all";
export type ToolRisk = (typeof toolRisk.enumValues)[number]; // "read-only" | "low" | "high"

// TODO: classifyRisk(tool, args): ToolRisk  (unknown tool → "high"; create_event with attendees → "high")
// TODO: needsApproval(mode, risk): boolean
