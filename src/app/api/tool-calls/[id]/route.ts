// POST /api/tool-calls/[id]  { decision: "approve" | "reject", timeZone? } → NDJSON stream. Plan §5.3 step 6. Phase 4.
// Approve runs the input STORED on the server, never one sent by the browser. Then the paused turn continues.
// Like /api/chat, it doesn't depend on the browser: closing the tab ends nothing, Stop does (M1).
import { z } from "zod";
import { executeTool, runAgentLoop } from "@/lib/ai/agent-loop";
import { toGeminiContents } from "@/lib/ai/history";
import { keepAlive, shownStatus } from "@/lib/ai/keep-alive";
import { hasPending } from "@/lib/ai/pending";
import { buildSystemPrompt } from "@/lib/ai/system-prompt";
import { lineTo, withParents } from "@/lib/branches";
import {
  claimToolCall,
  finishTurn,
  getConversation,
  interruptTurn,
  listMessages,
  pauseTurn,
  renewTurn,
  resumeTurn,
  settleToolCall,
  touchConversation,
} from "@/lib/db/queries";
import { getGoogleToken } from "@/lib/google";
import { createMcpSession } from "@/lib/mcp/client";
import { loadTools } from "@/lib/mcp/registry";
import { getUser } from "@/lib/session";
import { collectText, NDJSON_HEADERS, ndjsonStream } from "@/lib/stream/encode";

export const maxDuration = 300; // the most Vercel's free plan allows (needs Fluid Compute). keepAlive ends the turn before it

const Body = z.object({
  decision: z.enum(["approve", "reject"]),
  timeZone: z.string().max(64).optional(),
});

export async function POST(request: Request, ctx: RouteContext<"/api/tool-calls/[id]">) {
  const startedAt = Date.now();
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });
  const { decision, timeZone } = parsed.data;

  // Atomic: only the user's own call, and only while it still waits. A second click gets 404.
  const { id } = await ctx.params;
  const call = z.uuid().safeParse(id).success ? await claimToolCall(user.id, id, decision) : null;
  const convo = call && (await getConversation(user.id, call.conversationId));
  if (!call || !convo) return Response.json({ error: "Not found" }, { status: 404 });

  const googleToken = await getGoogleToken(user.id);
  const messageId = call.messageId;
  const textBefore = await resumeTurn(messageId);
  if (textBefore === null) return Response.json({ error: "Not found" }, { status: 404 }); // deleted just now

  const body = ndjsonStream(async (write) => {
    const { send, soFar } = collectText(write, textBefore);
    const live = keepAlive({ beat: () => renewTurn(messageId, soFar()), startedAt });
    send({ type: "start", messageId });
    if (!googleToken) send({ type: "reconnect-google" });
    const session = googleToken ? createMcpSession(googleToken, user.name) : null;

    try {
      const tools = session ? await loadTools(session) : [];
      const toolCtx = { session, tools, send, signal: live.signal };

      // 1. Run the stored call (or don't), and put its result where the placeholder was.
      let response: Record<string, unknown>;
      if (decision === "approve") {
        response = await executeTool(toolCtx, call);
      } else {
        send({ type: "tool-error", toolCallId: call.id, message: "Rejected.", retryable: false });
        response = { error: "The user rejected this action, so it did not run. Don't retry it unless they ask." };
      }
      const turn = await settleToolCall(call, response);
      if (!turn) return; // conversation deleted meanwhile

      // 2. Another card of this turn still waits: the turn continues after that decision.
      if (hasPending(turn.parts ?? [])) {
        await pauseTurn(turn.id);
        send({ type: "done", messageId: turn.id, status: "awaiting_approval" });
        return;
      }

      // 3. Continue the paused turn: Gemini reads the results and answers (or asks for more tools).
      // The history is the version this turn is in, also if another one is on screen by now.
      const messages = withParents(await listMessages(convo.id), convo.activeLeafId);
      const before = (lineTo(messages, turn.id) ?? []).slice(0, -1);
      const result = await runAgentLoop({
        ...toolCtx,
        contents: toGeminiContents(before),
        systemInstruction: buildSystemPrompt({ userName: user.name, timeZone, hasTools: tools.length > 0 }),
        messageId: turn.id,
        getMode: async () => (await getConversation(user.id, convo.id))?.approvalMode ?? "ask", // gone: ask
        resume: { parts: turn.parts ?? [], text: turn.content, model: turn.model },
      });

      const { text: content, parts, status, model, toolCalls } = result;
      await finishTurn({ id: turn.id, conversationId: convo.id, content, parts, status, model }, toolCalls);
      await touchConversation(convo.id);

      if (result.error) send({ type: "error", ...result.error });
      send({ type: "done", messageId: turn.id, status: shownStatus(result.status, live.signal) });
    } catch (e) {
      await interruptTurn(messageId).catch(() => {}); // the first error matters more; ndjsonStream reports it
      throw e;
    } finally {
      live.end();
      await session?.close();
    }
  });

  return new Response(body, { headers: NDJSON_HEADERS });
}