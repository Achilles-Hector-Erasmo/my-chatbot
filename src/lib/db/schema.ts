import { pgTable, pgEnum, text, uuid, jsonb, timestamp, date, index, primaryKey, type AnyPgColumn } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import type { Part } from "@google/genai";
import type { ToolDisplay } from "../stream/types";
// import { id } from "zod/locales"; // for env.ts connection for mcp/genAI spike

export * from "./auth-schema";

export const approvalMode = pgEnum("approval_mode", ["ask", "smart", "allow_all"]);
export const messageRole = pgEnum("message_role", ["user", "assistant"]);
export const messageStatus = pgEnum("message_status", ["complete", "interrupted", "awaiting_approval", "streaming"]);
export const toolRisk = pgEnum("tool_risk", ["read_only", "low", "high"]);
export const toolCallStatus = pgEnum("tool_call_status", ["pending_approval", "approved", "rejected", "running", "succeeded", "failed"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const conversation = pgTable(
    "conversation",
    {
     id: uuid("id").primaryKey().defaultRandom(),
     userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
     title: text("title").notNull().default("New chat"),
     approvalMode: approvalMode("approval_mode").notNull().default("ask"),
     // The last message of the version on screen (M2). null = a chat from before M2: its messages are one line, in order of time.
     // No foreign key: message already points here. If the message is missing, the newest one counts.
     activeLeafId: uuid("active_leaf_id"),
     createdAt: createdAt(),
     updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
    },
    (t) => [index("conversation_user_updated_idx").on(t.userId, t.updatedAt)],
);

export const message = pgTable(
    "message",
    {
     id: uuid("id").primaryKey().defaultRandom(),
     conversationId: uuid("conversation_id").notNull().references(() => conversation.id, {onDelete: "cascade" }),
     // The message before this one (M2). Two questions with the same parent are two versions. null = a first message, or saved before M2.
     // No onDelete: deleting a message that others follow fails, instead of taking them along.
     parentId: uuid("parent_id").references((): AnyPgColumn => message.id),
     role: messageRole("role").notNull(),
     content: text("content").notNull().default(""), // display text contents
     parts: jsonb("parts").$type<Part[]>(), // raw Gemini parts (keeps thoughtSignature) for history replay
     status: messageStatus("status").notNull().default("complete"),
     model: text("model"), // for fallback tracking to tag which Gemini model is being used
     heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }), // renewed every second while the server writes this reply; old = the server was cut off
     cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }), // Stop was pressed; the running turn reads it and ends
     createdAt: createdAt(),
    },
    (t) => [
        index("message_conversation_idx").on(t.conversationId, t.createdAt),
        index("message_parent_idx").on(t.parentId), // deleting a message looks for the ones that follow it
    ],
);

export const toolCall = pgTable(
    "tool_call",
    {
     id: uuid("id").primaryKey().defaultRandom(),
     messageId: uuid("message_id").notNull().references(() => message.id, { onDelete: "cascade" }),
     conversationId: uuid("conversation_id").notNull().references(() => conversation.id, { onDelete: "cascade" }),
     tool: text("tool").notNull(),
     input: jsonb("input").notNull(),
     risk: toolRisk("risk").notNull(),
     status: toolCallStatus("status").notNull(),
     display: jsonb("display").$type<ToolDisplay>(), // ToolDisplay, for re-rendering cards on reload
     error: text("error"),
     createdAt: createdAt(),
     completedAt: timestamp("completed_at", { withTimezone: true }),
    },
    (t) => [index("tool_call_message_idx").on(t.messageId)],
);

// A copy of the user's open Google Tasks (main list), so the home screen still has them when Google doesn't answer.
// Google stays the source of truth: only the sync writes these two tables, never the assistant's tools.
export const task = pgTable(
    "task",
    {
     userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
     googleId: text("google_id").notNull(),
     title: text("title").notNull(),
     due: date("due"), // YYYY-MM-DD; Google stores no time. null = no due date
     createdAt: createdAt(), // when it was first copied, not when it was made in Google
    },
    (t) => [primaryKey({ columns: [t.userId, t.googleId] })],
);

// How old the copy is. Its own table, because a user with no open tasks has no task rows.
export const taskSync = pgTable("task_sync", {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(), // when the read from Google began
});
