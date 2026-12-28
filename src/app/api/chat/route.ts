// POST /api/chat  { conversationId?, text, timeZone? } → NDJSON stream of StreamEvent. Plan §5.1, §5.3. Phase 3.
// Phase 4: the turn may pause for an approval; /api/tool-calls/[id] continues it.
// approvalMode (+ confirmAllowAll) is used only when this message starts a new chat; later changes go through PATCH.
// retry: the Retry button resends a message whose reply failed; the message is then not saved twice.
import { z } from "zod";
import { db } from "@/lib/db";
import { approvalMode, message } from "@/lib/db/schema";
import {
  createConversation,
  expirePendingToolCalls,
  getConversation,
  listMessages,
  saveAssistantTurn,
  touchConversation,
} from "@/lib/db/queries";
import { runAgentLoop } from "@/lib/ai/agent-loop";
import { toGeminiContents } from "@/lib/ai/history";
import { buildSystemPrompt } from "@/lib/ai/system-prompt";
import { getGoogleToken } from "@/lib/google";
import { createMcpSession } from "@/lib/mcp/client";
import { loadTools } from "@/lib/mcp/registry";
import { getUser } from "@/lib/session";
import { NDJSON_HEADERS, ndjsonStream } from "@/lib/stream/encode";
import { isRepeatOf } from "@/lib/stream/retry";

export const maxDuration = 60;

const Body = z
  .object({
    conversationId: z.uuid().optional(),
    text: z.string().trim().min(1).max(4000),
    timeZone: z.string().max(64).optional(),
    approvalMode: z.enum(approvalMode.enumValues).optional(),
    confirmAllowAll: z.literal(true).optional(), // the UI sends it only after the warning dialog
    retry: z.literal(true).optional(),
  })
  .refine((b) => b.approvalMode !== "allow_all" || b.confirmAllowAll, "allow_all needs confirmAllowAll: true.");

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });
  const { conversationId, text, timeZone, approvalMode: mode, retry } = parsed.data;

  // An existing conversation must belong to this user; otherwise it "doesn't exist" (FR-3).
  let convo = conversationId ? await getConversation(user.id, conversationId) : null;
  if (conversationId && !convo) return Response.json({ error: "Not found" }, { status: 404 });
  const isNew = !convo;
  convo ??= await createConversation(user.id, text.slice(0, 60), mode);
  const { id, title } = convo;

  if (!isNew) await expirePendingToolCalls(id); // cards nobody decided on are skipped, not run later
  // Retry: the failed reply saved nothing, so this message may already be the last row. Don't save it twice.
  const last = retry && !isNew ? (await listMessages(id)).at(-1) : undefined;
  if (!isRepeatOf(last, text)) await db.insert(message).values({ conversationId: id, role: "user", content: text });
  const history = await listMessages(id);
  const assistantId = crypto.randomUUID();
  const googleToken = await getGoogleToken(user.id);

  const body = ndjsonStream(async (send) => {
    if (isNew) send({ type: "conversation", id, title });
    if (!googleToken) send({ type: "reconnect-google" }); // chat still works, just without tools

    const session = googleToken ? createMcpSession(googleToken, user.name) : null;
    try {
      const tools = session ? await loadTools(session) : [];

      const result = await runAgentLoop({
        contents: toGeminiContents(history),
        systemInstruction: buildSystemPrompt({ userName: user.name, timeZone, hasTools: tools.length > 0 }),
        messageId: assistantId,
        getMode: async () => (await getConversation(user.id, id))?.approvalMode ?? "ask", // gone: ask
        send,
        signal: request.signal, // fires when the browser aborts (Stop button / closed tab)
        session,
        tools,
      });

      if (result.text || result.parts.length || result.toolCalls.length) {
        const { text: content, parts, status, model, toolCalls } = result;
        await saveAssistantTurn({ id: assistantId, conversationId: id, role: "assistant", content, parts, status, model }, toolCalls);
      }
      await touchConversation(id);

      if (result.error) send({ type: "error", ...result.error });
      send({ type: "done", messageId: assistantId, status: result.status });
    } finally {
      await session?.close(); // last: saving the turn must not wait for a slow connection
    }
  });

  return new Response(body, { headers: NDJSON_HEADERS });
}