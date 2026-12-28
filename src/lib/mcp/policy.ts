// Risk policy, plan §5.4. Pure functions → unit-test every row × 3 modes (add vitest, then policy.test.ts beside this file).
// classifyRisk: how much harm could this tool call do? needsApproval: given the chat's mode, must the user confirm?
import type { approvalMode, toolRisk } from "@/lib/db/schema";

export type ApprovalMode = (typeof approvalMode.enumValues)[number]; // "ask" | "smart" | "allow_all"
export type ToolRisk = (typeof toolRisk.enumValues)[number]; // "read-only" | "low" | "high"

// TODO: classifyRisk(tool, args): ToolRisk  (unknown tool → "high"; create_event with attendees → "high")
// TODO: needsApproval(mode, risk): boolean

const READ_ONLY = new Set([
    "list_events", "get_event", "search_events", "list_calendars", "suggest_time",
    "search_threads", "get_thread", "get_message",
    "tasks_list",
]);

// Changes only the user's own data, and nobody else is notified.
const LOW = new Set(["tasks_create", "tasks_complete", "tasks_update", "tasks_delete", "create_draft"]);

// Can't be undone from here, so Smart asks for these too, whatever their risk.
const DELETES = new Set(["delete_event", "tasks_delete"]);

export function classifyRisk(tool: string, args: Record<string, unknown>): ToolRisk {
    if (READ_ONLY.has(tool)) return "read_only";
    if (LOW.has(tool)) return "low";
    if (tool === "create_event") {
        // Guests get an invitation email, so other people are affected.
        const hasGuests = nonEmpty(args.attendees) || nonEmpty(args.attendeeEmails);
        return hasGuests ? "high" : "low";
    }
    // discord_post, and update_event / delete_event / respond_to_event (always high, decided in S3).
    // Also any tool added later: safest default.
    return "high";
}

export function needsApproval(mode: ApprovalMode, risk: ToolRisk, tool: string): boolean {
    if (risk === "read_only") return false;
    if (mode === "ask") return true;
    if (mode === "smart") return risk === "high" || DELETES.has(tool);
    return false; // allow_all: the user accepted the warning card
}

const nonEmpty = (value: unknown) => Array.isArray(value) && value.length > 0;