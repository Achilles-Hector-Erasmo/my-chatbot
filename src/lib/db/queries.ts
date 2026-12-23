import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { resolvePending } from "../ai/pending";
import { db } from "./index";
import { conversation, message, toolCall } from "./schema";

type ApprovalModeValue = (typeof conversation.$inferInsert)["approvalMode"];

// Data access for chat. Conversation lookups always filter by userId, so nobody can reach another user's data (FR-3).

export function listConversations(userId: string) {
  return db
    .select({ id: conversation.id, title: conversation.title, updatedAt: conversation.updatedAt })
    .from(conversation)
    .where(eq(conversation.userId, userId))
    .orderBy(desc(conversation.updatedAt));
}

export async function getConversation(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(conversation)
    .where(and(eq(conversation.id, id), eq(conversation.userId, userId)));
  return row ?? null;
}

/** approvalMode: the mode picked before the first message; the database default ("ask") if none. */
export async function createConversation(userId: string, title: string, approvalMode?: ApprovalModeValue) {
  const [row] = await db.insert(conversation).values({ userId, title, approvalMode }).returning();
  return row;
}

/** Only call after getConversation() confirmed ownership. */
export function listMessages(conversationId: string) {
  return db
    .select({ id: message.id, role: message.role, content: message.content, parts: message.parts, status: message.status })
    .from(message)
    .where(eq(message.conversationId, conversationId))
    .orderBy(asc(message.createdAt));
}

/** Tool calls of a conversation, for the cards on reload. Only call after getConversation() confirmed ownership. */
export function listToolCalls(conversationId: string) {
  return db
    .select({
      id: toolCall.id,
      messageId: toolCall.messageId,
      tool: toolCall.tool,
      input: toolCall.input,
      risk: toolCall.risk,
      status: toolCall.status,
      display: toolCall.display,
      error: toolCall.error,
    })
    .from(toolCall)
    .where(eq(toolCall.conversationId, conversationId))
    .orderBy(asc(toolCall.createdAt));
}

type NewMessage = typeof message.$inferInsert & { id: string };
type NewToolCall = Omit<typeof toolCall.$inferInsert, "messageId" | "conversationId">;

/**
 * Saves the assistant message and its new tool calls together (both or neither).
 * The first save inserts the message; after an approval the same turn is saved again, which updates it (upsert).
 */
export async function saveAssistantTurn(msg: NewMessage, calls: NewToolCall[]) {
  await db.transaction(async (tx) => {
    const { content, parts, status, model } = msg;
    await tx.insert(message).values(msg).onConflictDoUpdate({ target: message.id, set: { content, parts, status, model } });
    if (calls.length === 0) return;
    await tx.insert(toolCall).values(calls.map((c) => ({ ...c, messageId: msg.id, conversationId: msg.conversationId })));
  });
}

/**
 * Takes a tool call that waits for approval: approve → "running", reject → "rejected".
 * One UPDATE with every condition in its WHERE, so a double click or a second tab can never run it twice,
 * and only the user's own tool calls match. null = not found, not theirs, or already decided.
 */
export async function claimToolCall(userId: string, id: string, decision: "approve" | "reject") {
  const owned = db.select({ id: conversation.id }).from(conversation).where(eq(conversation.userId, userId));
  const [row] = await db
    .update(toolCall)
    .set(decision === "approve" ? { status: "running" } : { status: "rejected", error: "Rejected.", completedAt: new Date() })
    .where(and(eq(toolCall.id, id), eq(toolCall.status, "pending_approval"), inArray(toolCall.conversationId, owned)))
    .returning();
  return row ?? null;
}

/**
 * Saves a decided tool call and puts its result into the paused turn, in one transaction.
 * FOR UPDATE locks the message row, so two decisions finishing at once can't overwrite each other's parts.
 */
export async function settleToolCall(call: typeof toolCall.$inferSelect, response: Record<string, unknown>) {
  return db.transaction(async (tx) => {
    const { status, display, error, completedAt } = call;
    await tx.update(toolCall).set({ status, display, error, completedAt }).where(eq(toolCall.id, call.id));
    const [msg] = await tx.select().from(message).where(eq(message.id, call.messageId)).for("update");
    if (!msg) return null; // the conversation was deleted meanwhile
    const parts = resolvePending(msg.parts ?? [], call.id, response);
    await tx.update(message).set({ parts }).where(eq(message.id, msg.id));
    return { ...msg, parts };
  });
}

/** A new user message cancels approvals still waiting: approving later, out of context, would be risky. */
export async function expirePendingToolCalls(conversationId: string) {
  await db
    .update(toolCall)
    .set({ status: "rejected", error: "Skipped: a new message was sent.", completedAt: new Date() })
    .where(and(eq(toolCall.conversationId, conversationId), eq(toolCall.status, "pending_approval")));
}

/** Renames a conversation or changes its approval mode. null = not found, or not this user's (FR-3).
 *  A rename keeps updatedAt (the schema would set it to now), so the chat doesn't jump to the top of the sidebar. */
export async function updateConversation(
  userId: string,
  id: string,
  changes: Pick<typeof conversation.$inferInsert, "title" | "approvalMode">,
) {
  const [row] = await db
    .update(conversation)
    // undefined fields are left as they are
    .set(changes.title === undefined ? changes : { ...changes, updatedAt: sql`${conversation.updatedAt}` })
    .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
    .returning({ id: conversation.id, title: conversation.title, approvalMode: conversation.approvalMode });
  return row ?? null;
}

export async function touchConversation(id: string) {
  await db.update(conversation).set({ updatedAt: new Date() }).where(eq(conversation.id, id));
}

export async function deleteConversation(userId: string, id: string) {
  const deleted = await db
    .delete(conversation)
    .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
    .returning({ id: conversation.id });
  return deleted.length > 0;
}