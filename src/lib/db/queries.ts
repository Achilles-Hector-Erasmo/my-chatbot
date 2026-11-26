import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "./index";
import { conversation, message, toolCall } from "./schema";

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

export async function createConversation(userId: string, title: string) {
  const [row] = await db.insert(conversation).values({ userId, title }).returning();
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

/** Saves the assistant message and its tool calls together (both or neither). */
export async function saveAssistantTurn(msg: NewMessage, calls: NewToolCall[]) {
  await db.transaction(async (tx) => {
    await tx.insert(message).values(msg);
    if (calls.length === 0) return;
    await tx.insert(toolCall).values(calls.map((c) => ({ ...c, messageId: msg.id, conversationId: msg.conversationId })));
  });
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