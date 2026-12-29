import "server-only";
import { and, asc, desc, eq, inArray, lt, notExists, sql } from "drizzle-orm";
import { resolvePending } from "../ai/pending";
import type { Beat } from "../ai/keep-alive";
import { activeLine, lineTo, newestEnd, versionsOf } from "../branches";
import { db } from "./index";
import { isAlreadyAsked, isEmptyReply } from "../stream/retry";
import { compareTasks, type SavedTask } from "../today/sync";
import { conversation, message, task, taskSync, toolCall, user } from "./schema";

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

// The server renews heartbeat_at while it writes a reply. Older than this: the server was cut off (time limit, crash).
// Compared inside the database, so a wrong clock on one machine doesn't matter.
const alive = sql<boolean>`coalesce(${message.heartbeatAt} > now() - interval '15 seconds', false)`;

const messageFields = {
  id: message.id,
  parentId: message.parentId,
  role: message.role,
  content: message.content,
  parts: message.parts,
  status: message.status,
  model: message.model,
  heartbeatAt: message.heartbeatAt,
  alive,
  stopRequested: sql<boolean>`${message.cancelRequestedAt} is not null`,
};

const toolCallFields = {
  id: toolCall.id,
  messageId: toolCall.messageId,
  tool: toolCall.tool,
  input: toolCall.input,
  risk: toolCall.risk,
  status: toolCall.status,
  display: toolCall.display,
  error: toolCall.error,
};

/** Every message of a chat, in all versions: branches.ts picks the ones to show. Only call after getConversation() confirmed ownership. */
export function listMessages(conversationId: string) {
  return db
    .select(messageFields)
    .from(message)
    .where(eq(message.conversationId, conversationId))
    .orderBy(asc(message.createdAt));
}

/** Tool calls of a conversation, for the cards on reload. Only call after getConversation() confirmed ownership. */
export function listToolCalls(conversationId: string) {
  return db
    .select(toolCallFields)
    .from(toolCall)
    .where(eq(toolCall.conversationId, conversationId))
    .orderBy(asc(toolCall.createdAt));
}

/** One message with its tool calls, for polling a running reply. null = not found, or not this user's (FR-3). */
export async function getMessage(userId: string, id: string) {
  const [row] = await db
    .select(messageFields)
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(and(eq(message.id, id), eq(conversation.userId, userId)));
  if (!row) return null;
  const calls = await db.select(toolCallFields).from(toolCall).where(eq(toolCall.messageId, id)).orderBy(asc(toolCall.createdAt));
  return { row, calls };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const TITLE_CHARS = 60; // a new chat is named after its first message

// clock_timestamp(): now() is the same for the whole transaction, and messages are sorted by this time.
const createdAt = sql`clock_timestamp()`;

async function saveQuestion(tx: Tx, conversationId: string, text: string, parentId: string | null) {
  const question = { id: crypto.randomUUID(), parentId, role: "user" as const, content: text, parts: null };
  await tx.insert(message).values({ ...question, conversationId, createdAt });
  return question;
}

/** The empty reply the turn will fill in. */
async function saveEmptyReply(tx: Tx, conversationId: string, id: string, parentId: string | null) {
  await tx.insert(message).values({ id, conversationId, parentId, role: "assistant", status: "streaming", heartbeatAt: sql`now()`, createdAt });
}

type StartChat = { userId: string; text: string; assistantId: string; approvalMode?: ApprovalModeValue };

/**
 * Begins a new chat: the chat, its first message and the empty reply are saved together or not at all.
 * If this fails, the browser never learns the chat's id, so Retry starts over: nothing may be left behind (C9).
 * approvalMode: the mode picked before the first message; the database default ("ask") if none.
 */
export async function startChat({ userId, text, assistantId, approvalMode }: StartChat) {
  return db.transaction(async (tx) => {
    const [convo] = await tx
      .insert(conversation)
      .values({ userId, title: text.slice(0, TITLE_CHARS), approvalMode, activeLeafId: assistantId })
      .returning();
    const question = await saveQuestion(tx, convo.id, text, null);
    await saveEmptyReply(tx, convo.id, assistantId, question.id);
    return { convo, begun: { history: [question], question: { id: question.id, versions: [question.id] } } };
  });
}

/** Gives a chat from before M2 its parents: each message follows the one saved before it. */
async function linkMessages(tx: Tx, conversationId: string) {
  const before = tx
    .select({ id: message.id, parentId: sql<string | null>`lag(${message.id}) over (order by ${message.createdAt})`.as("before_id") })
    .from(message)
    .where(eq(message.conversationId, conversationId))
    .as("before");
  await tx.update(message).set({ parentId: sql`${before.parentId}` }).from(before).where(eq(message.id, before.id));
}

type StartTurn = { conversationId: string; text: string; assistantId: string; parentId?: string | null; retry?: boolean };

/**
 * Begins a turn in an existing chat: saves the user's message and an empty reply with status "streaming".
 * Returns the history for Gemini, and the question with the ids of all its versions, for the browser.
 * parentId: the message the new one follows, so the history is only the version that leads there (M2). null = a new first message.
 * Without it, the new one follows the version on screen. Either way, the new reply is on screen from now on.
 * "running" = a reply is still running in this conversation, in any version. "gone" = parentId isn't in this conversation.
 * Then nothing changes, so waiting approvals stay too.
 * The conversation row is locked first: of two messages sent at the same moment, the second one sees the first one's reply.
 * Only call after getConversation() confirmed ownership.
 */
export async function startTurn({ conversationId, text, assistantId, parentId, retry }: StartTurn) {
  return db.transaction(async (tx) => {
    const [convo] = await tx
      .select({ activeLeafId: conversation.activeLeafId })
      .from(conversation)
      .where(eq(conversation.id, conversationId))
      .for("no key update");
    const activeLeafId = convo?.activeLeafId ?? null;
    if (activeLeafId === null) await linkMessages(tx, conversationId);
    const rows = await tx
      .select(messageFields)
      .from(message)
      .where(eq(message.conversationId, conversationId))
      .orderBy(asc(message.createdAt));
    if (rows.some((r) => r.status === "streaming" && r.alive)) return "running" as const;
    const line = parentId === undefined ? activeLine(rows, activeLeafId) : lineTo(rows, parentId);
    if (!line) return "gone" as const;

    // Cards nobody decided on are skipped, not run later. In every version: only one can go on.
    await tx
      .update(toolCall)
      .set({ status: "rejected", error: "Skipped: a new message was sent.", completedAt: new Date() })
      .where(and(eq(toolCall.conversationId, conversationId), eq(toolCall.status, "pending_approval")));

    // Retry: drop the failed reply if it holds nothing and nothing follows it, so the question before it isn't saved twice.
    const last = line.at(-1);
    if (retry && last && isEmptyReply(last) && !rows.some((r) => r.parentId === last.id)) {
      const calls = await tx.select({ id: toolCall.id }).from(toolCall).where(eq(toolCall.messageId, last.id)).limit(1);
      if (calls.length === 0) {
        await tx.delete(message).where(eq(message.id, last.id));
        line.pop();
      }
    }

    const asked = retry && isAlreadyAsked(line, text) ? line.findLast((r) => r.role === "user") : undefined;
    const question = asked ?? (await saveQuestion(tx, conversationId, text, line.at(-1)?.id ?? null));
    const history = (asked ? line : [...line, question]).map((r) => ({ id: r.id, role: r.role, content: r.content, parts: r.parts }));
    await saveEmptyReply(tx, conversationId, assistantId, history.at(-1)?.id ?? null);
    await tx.update(conversation).set({ activeLeafId: assistantId }).where(eq(conversation.id, conversationId));
    return { history, question: { id: question.id, versions: versionsOf(asked ? rows : [...rows, question], question.id) } };
  });
}

/**
 * Puts another version of a question on screen, down to its newest message (M2). Returns all messages and the new active leaf.
 * "running" = a reply is still running in this conversation. "gone" = it has no such question, or no versions at all yet (a chat
 * from before M2). Then nothing changes. The conversation row is locked, so a message sent at the same moment comes before or after.
 * Only call after getConversation() confirmed ownership.
 */
export async function showVersion(conversationId: string, questionId: string) {
  return db.transaction(async (tx) => {
    const [convo] = await tx
      .select({ activeLeafId: conversation.activeLeafId })
      .from(conversation)
      .where(eq(conversation.id, conversationId))
      .for("no key update");
    const rows = await tx
      .select(messageFields)
      .from(message)
      .where(eq(message.conversationId, conversationId))
      .orderBy(asc(message.createdAt));
    if (rows.some((r) => r.status === "streaming" && r.alive)) return "running" as const;
    if (!convo?.activeLeafId || !versionsOf(rows, questionId).length) return "gone" as const;

    const activeLeafId = newestEnd(rows, questionId);
    // Keeps updatedAt (the schema would set it to now), so looking at a version doesn't move the chat up in the sidebar.
    await tx.update(conversation).set({ activeLeafId, updatedAt: sql`${conversation.updatedAt}` }).where(eq(conversation.id, conversationId));
    return { rows, activeLeafId };
  });
}

type FinishedReply = Pick<typeof message.$inferSelect, "id" | "conversationId" | "content" | "parts" | "status" | "model">;
type NewToolCall = Omit<typeof toolCall.$inferInsert, "messageId" | "conversationId">;

/**
 * Saves how a turn ended, and its new tool calls, together (both or neither). The row exists since startTurn or startChat.
 * false = the conversation was deleted meanwhile, so there is nothing to save.
 */
export async function finishTurn({ id, conversationId, ...reply }: FinishedReply, calls: NewToolCall[]) {
  return db.transaction(async (tx) => {
    const saved = await tx.update(message).set(reply).where(eq(message.id, id)).returning({ id: message.id });
    if (saved.length === 0) return false;
    if (calls.length > 0) await tx.insert(toolCall).values(calls.map((c) => ({ ...c, messageId: id, conversationId })));
    return true;
  });
}

/** A decided approval continues its reply: "streaming" again, with an old Stop forgotten. Returns the text so far; null = deleted. */
export async function resumeTurn(id: string) {
  const [row] = await db
    .update(message)
    .set({ status: "streaming", heartbeatAt: sql`now()`, cancelRequestedAt: null })
    .where(eq(message.id, id))
    .returning({ content: message.content });
  return row?.content ?? null;
}

/** Another card of the reply still waits: pause again. Not while a call approved in another tab runs: that one goes on. */
export async function pauseTurn(id: string) {
  const running = db.select({ id: toolCall.id }).from(toolCall).where(and(eq(toolCall.messageId, id), eq(toolCall.status, "running")));
  await db
    .update(message)
    .set({ status: "awaiting_approval" })
    .where(and(eq(message.id, id), eq(message.status, "streaming"), notExists(running)));
}

/**
 * One heartbeat of a running reply: saves the text so far, and tells whether to stop.
 * Only touches a reply that is still "streaming", so a late heartbeat can't overwrite the finished one.
 */
export async function renewTurn(id: string, content: string): Promise<Beat> {
  const [row] = await db
    .update(message)
    .set({ content, heartbeatAt: sql`now()` })
    .where(and(eq(message.id, id), eq(message.status, "streaming")))
    .returning({ cancelRequestedAt: message.cancelRequestedAt });
  if (row) return row.cancelRequestedAt ? "stop" : "ok";
  const [found] = await db.select({ id: message.id }).from(message).where(eq(message.id, id));
  return found ? "ok" : "gone";
}

/** Stop was pressed. The running turn sees it at its next heartbeat. false = not this user's reply, or it already ended. */
export async function requestStop(userId: string, id: string) {
  const owned = db.select({ id: conversation.id }).from(conversation).where(eq(conversation.userId, userId));
  const rows = await db
    .update(message)
    .set({ cancelRequestedAt: sql`now()` })
    .where(and(eq(message.id, id), eq(message.status, "streaming"), inArray(message.conversationId, owned)))
    .returning({ id: message.id });
  return rows.length > 0;
}

/** The turn broke before finishTurn: end the reply now, or Retry would be refused until its heartbeat is too old. */
export async function interruptTurn(id: string) {
  await db.update(message).set({ status: "interrupted" }).where(and(eq(message.id, id), eq(message.status, "streaming")));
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

/**
 * The saved copy of the user's open tasks. syncedAt null = never saved, which isn't the same as no open tasks.
 * now: the database's clock. Take it before asking Google and pass it to saveTasks, so a wrong clock on one machine doesn't matter.
 */
export async function getSavedTasks(userId: string) {
  // From user, so there is always a row. One query: the tasks and their age belong together.
  const rows = await db
    .select({ now: sql`now()`.mapWith(taskSync.syncedAt), syncedAt: taskSync.syncedAt, id: task.googleId, title: task.title, due: task.due })
    .from(user)
    .leftJoin(taskSync, eq(taskSync.userId, user.id))
    .leftJoin(task, eq(task.userId, user.id))
    .where(eq(user.id, userId));
  if (rows.length === 0) return null; // the user was deleted
  const tasks = rows.flatMap(({ id, title, due }) => (id !== null && title !== null ? [{ id, title, due: due ?? undefined }] : []));
  return { tasks, syncedAt: rows[0].syncedAt, now: rows[0].now };
}

/**
 * Makes the copy equal to Google's list. Only call with the complete list: a task that isn't in it leaves the copy.
 * readAt: when the read from Google began (now from getSavedTasks).
 * false = a read that began later is already saved, so nothing changes. The first statement also locks the user's
 * task_sync row until the end, so of two syncs at once the second one waits and then compares with the first one's result.
 */
export async function saveTasks(userId: string, fresh: SavedTask[], readAt: Date) {
  return db.transaction(async (tx) => {
    const newest = await tx
      .insert(taskSync)
      .values({ userId, syncedAt: readAt })
      .onConflictDoUpdate({
        target: taskSync.userId,
        set: { syncedAt: sql`excluded.synced_at` },
        setWhere: lt(taskSync.syncedAt, sql`excluded.synced_at`),
      })
      .returning({ userId: taskSync.userId });
    if (newest.length === 0) return false;

    const rows = await tx.select({ id: task.googleId, title: task.title, due: task.due }).from(task).where(eq(task.userId, userId));
    const { save, remove } = compareTasks(rows.map((r) => ({ ...r, due: r.due ?? undefined })), fresh);
    if (remove.length > 0) await tx.delete(task).where(and(eq(task.userId, userId), inArray(task.googleId, remove)));
    if (save.length > 0) {
      await tx
        .insert(task)
        .values(save.map((t) => ({ userId, googleId: t.id, title: t.title, due: t.due ?? null })))
        .onConflictDoUpdate({ target: [task.userId, task.googleId], set: { title: sql`excluded.title`, due: sql`excluded.due` } });
    }
    return true;
  });
}
