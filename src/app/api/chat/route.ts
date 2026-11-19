// POST /api/chat  { conversationId?, text } → NDJSON stream of StreamEvent. Plan §5.1, §5.3. Phase 2.
// TODO: export const maxDuration = 60; requireUser(); runAgentLoop(); encode with @/lib/stream/encode.
export async function POST() {
  return Response.json({ error: "Not implemented" }, { status: 501 });
}
