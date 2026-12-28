// POST /api/chat  { conversationId?, text, timeZone? } → NDJSON stream of StreamEvent. Plan §5.1, §5.3. Phase 3.
// Phase 4: the turn may pause for an approval; /api/tool-calls/[id] continues it.
// approvalMode (+ confirmAllowAll) is used only when this message starts a new chat; later changes go through PATCH.
// retry: the Retry button resends a message whose reply failed; the message is then not saved twice.
// The reply is in the database from the start (status "streaming"), so it always has a status, however it ends (M1).
// The turn doesn't depend on the browser: closing the tab ends nothing. Stop, a deleted chat and the time limit do (keepAlive).
import { z } from "zod";
import { approvalMode } from "@/lib/db/schema";
import {
  createConversation,
  finishTurn,
  getConversation,
  interruptTurn,
  renewTurn,
  startTurn,
  touchConversation,
} from "@/lib/db/queries";
import { runAgentLoop } from "@/lib/ai/agent-loop";
import { toGeminiContents } from "@/lib/ai/history";
import { hitTimeLimit, keepAlive } from "@/lib/ai/keep-alive";
import { buildSystemPrompt } from "@/lib/ai/system-prompt";
import { getGoogleToken } from "@/lib/google";
import { createMcpSession } from "@/lib/mcp/client";
import { loadTools } from "@/lib/mcp/registry";
import { getUser } from "@/lib/session";
import { NDJSON_HEADERS, ndjsonStream, type Send } from "@/lib/stream/encode";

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
  const startedAt = Date.now();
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

  const googleToken = await getGoogleToken(user.id); // before startTurn: if this fails, no reply is left "streaming"
  const assistantId = crypto.randomUUID();
  const history = await startTurn({ conversationId: id, text, assistantId, retry });
  if (!history) return Response.json({ error: "A reply is still running. Wait or press Stop." }, { status: 409 });

  const body = ndjsonStream(async (write) => {
    let soFar = "";
    const send: Send = (event) => {
      if (event.type === "text-delta") soFar += event.delta;
      write(event);
    };
    const turn = keepAlive({ beat: () => renewTurn(assistantId, soFar), startedAt });
    send({ type: "start", messageId: assistantId });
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
        signal: turn.signal, // not request.signal: that one fires when the tab closes
        session,
        tools,
      });

      const { text: content, parts, model, toolCalls } = result;
      const empty = !content && !parts.length && !toolCalls.length;
      const status = empty ? "interrupted" : result.status; // an empty reply never counts as complete
      await finishTurn({ id: assistantId, conversationId: id, content, parts, status, model }, toolCalls);
      await touchConversation(id);

      if (result.error) send({ type: "error", ...result.error });
      const stopped = turn.signal.aborted && !hitTimeLimit(turn.signal);
      const cutOff = status === "interrupted" && !stopped; // the time limit, an error, or an empty answer
      send({ type: "done", messageId: assistantId, status: cutOff ? "cut_off" : status });
    } catch (e) {
      await interruptTurn(assistantId).catch(() => {}); // the first error matters more; ndjsonStream reports it
      throw e;
    } finally {
      turn.end();
      await session?.close(); // last: saving the turn must not wait for a slow connection
    }
  });

  return new Response(body, { headers: NDJSON_HEADERS });
}