# Plan: M1 Reply survives closing the tab
Branch `feat/background-replies` from `main`. **Needs a migration (ask first).** It may touch the approval route. Written 2026-12-23.

## Step 0: measure first (no code)
In `npm run dev`, while a reply streams:
1. Alt-tab away for 20 s, then minimize the browser for 20 s: does the reply finish?
2. Click another chat in the sidebar, then come back: is the reply complete?
3. Reload, close the tab, or click **New chat** (a full page load): the reply is cut off (expected; this is the gap).
4. On a phone, lock the screen for 30 s.

Write the results into the M1 card. If 1 and 2 already work, M1 is only about 3 and 4.

## Why replies stop today
- `/api/chat` and `/api/tool-calls/[id]` pass `request.signal` to the agent loop, so a closed connection aborts Gemini and the tools.
- The assistant message is saved only at the end (`saveAssistantTurn`), so a reply cut off mid-way leaves nothing in the database.

## The design (no new dependency)
- **Save early:** insert the assistant message at the start with status `streaming`, and update it at the end. This is the **migration**: add `streaming` to the `message_status` enum, and `cancel_requested_at` (timestamp, null) to `message`.
- **Detach the work:** the loop gets its own `AbortController`, not `request.signal`. Register the turn's promise with `after()` (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`), so the function keeps running up to `maxDuration` after the browser leaves. Writes to a closed stream are ignored.
- **Stop becomes a request:** `POST /api/chat/stop { messageId }` sets `cancel_requested_at` (owner check, as for the other routes). The loop checks it between Gemini chunks and before every tool call, then aborts. Stop takes about a second instead of being instant.
- **Coming back:** the chat page sees a `streaming` message and shows "Still working…". The client calls `router.refresh()` every 2 s until the status changes. A `streaming` row older than 70 s is shown as cut off (as in C8), since the 60 s limit has killed it.

## Commits
1. Migration and schema (ask before `db:migrate`).
2. `saveAssistantTurn` split into "start" (insert `streaming`) and "finish" (update). `claimToolCall` / `settleToolCall` are not touched.
3. `/api/chat`: its own controller, `after()`, and the cancel check in `agent-loop.ts`.
4. `POST /api/chat/stop` and the Stop button calling it (it still aborts the fetch too).
5. The page and client polling for `streaming` messages, and the 70 s cut-off display.
6. The same for `/api/tool-calls/[id]`, after an approval.
7. Docs: the roadmap and the README error-handling table.

## Decide before coding
1. Is Stop taking about a second acceptable?
2. Poll every 2 s, or only when the tab is visible (Page Visibility API)? Recommended: only when visible.
3. Should a turn that pauses for an approval still end the request as it does now? (Yes: approvals stay user-driven.)

## Risks
- Vercel Hobby: `after()` counts toward the same 60 s. Slow Gemini plus tools can still hit it.
- Two tabs on the same chat both poll. That's harmless, but it doubles the database reads.
