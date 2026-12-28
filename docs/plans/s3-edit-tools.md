# Plan: S3 AI edits tasks and events
Branch `feat/edit-tools` from `main`. No migration. **Touches `src/lib/mcp/policy.ts`: ask first.** Written 2026-12-23, revised 2026-12-28 (approval cards name the item).

## The catch found while planning
Google's Calendar MCP tools take only an `eventId` (from `docs/mcp-tools-snapshot.json`):
- `update_event`: `eventId` plus the changed fields, and `addedAttendees` / `removedAttendeeEmails`. `notificationLevel` defaults to `ALL`.
- `delete_event`: `eventId`, `calendarId`, `notificationLevel` (default `ALL`). Marked `destructiveHint: true`.
- `respond_to_event`: `eventId`, `responseStatus`, an optional comment. `notificationLevel` defaults to `EXTERNAL_ONLY`, so it tells the organizer.

The task tools have the same gap: they take only a `taskId`. So the call's input alone can't name the item on the approval card, and `classifyRisk` can't see whether an event has guests.

## Decisions
1. Event edits (`update_event`, `delete_event`, `respond_to_event`) are always high risk, even when the lookup below shows no guests.
2. Deletes (`delete_event`, `tasks_delete`) always ask in Ask and Smart. In Allow all they run without asking, like every other change (decided 2026-12-28, replacing "deletes still ask in Allow all").
3. `tasks_update` and `tasks_delete` are low risk. `tasks_delete` still asks in Smart, by decision 2.
4. An approval card names the item: its title and date (with the year), not just its id. This covers `update_event`, `delete_event`, `respond_to_event`, `tasks_update`, `tasks_delete` and `tasks_complete`.
5. The item is saved in `tool_call.display` while the call is pending, so the card survives a reload.
6. If the lookup fails, the card still asks, and says the item couldn't be looked up.
7. Out of scope: moving a task between lists (only `@default` is used today), and removing a due date (`tasks_update` can only change it).

## How the lookup works
1. The model asks for a change. The policy decides from the tool and its input, as today.
2. Only if the call needs approval, the server looks the item up. A call that runs without a card costs no extra request.
   - Events: `get_event` on Google's Calendar MCP, with the same `eventId` and `calendarId` as the call.
   - Tasks: a new read-only tool on our own server, `tasks_get`. `tasks_list` won't do: it returns only the first 50 open tasks. `tasks_get` stays off the allowlist, so Gemini never sees it.
3. The lookup has 5 seconds. An error, a timeout or an answer without an id counts as "couldn't be looked up". It never blocks the card.
4. The result is a new `ToolDisplay` kind:
   `{ kind: "target"; item: "event" | "task"; title: string | null; when?: string; series?: boolean }`. `title: null` means the lookup failed.
5. `saveAssistantTurn` already saves `display`, so the pending row keeps it. The column is `jsonb`, so only the TypeScript type grows.
6. `summarizeCall(tool, input, display)` writes the card's main line. The stream and the page load both call it, so the card reads the same before and after a reload.

| Call | Card text |
|---|---|
| `update_event`, new start | Change the event "Test S3" (Tue, Dec 29, 2026, 2:00 PM): starts Tue, Dec 29, 2026, 4:00 PM |
| `delete_event` | Delete the event "Test S3" (Tue, Dec 29, 2026, 2:00 PM) |
| `delete_event`, whole series | Delete every occurrence of "Math class" (first on Mon, Sep 7, 2026, 9:00 AM) |
| `respond_to_event` | Reply "accepted" to "Team sync" (Wed, Dec 30, 2026, 10:00 AM) |
| `tasks_update`, new title | Change the task "Test S3" (due Wed, Dec 30, 2026): title "Test S3b" |
| `tasks_delete` | Delete the task "Test S3" (due Wed, Dec 30, 2026). This can't be undone. |
| `tasks_complete` | Mark "Test S3" (due Wed, Dec 30, 2026) as completed |
| Lookup failed | Delete an event. It couldn't be looked up, so check the id under "Exact details". |

- **Why `series`:** for a whole series, Google returns the date of its first instance, which would mislead without saying so. It is true when the event has `recurrence`.
- **Titles are untrusted:** anyone can send an invitation. Titles are shown as plain text, through `cleanTitle` (removes invisible characters, cuts at 100).
- **After the decision:** a normal result card replaces the item. If the call was cancelled, failed or cut off, the card keeps naming the item, so "Check whether it ran" says what to check. A delete has no result card, so it also keeps the name.

## Commits
1. **Task tools** in `src/mcp-server/tasks.ts`, tests in `tasks.test.ts` with the fake `fetch`:
   - `tasks_update`: PATCH with only the fields given (title, notes, due), at least one required, the same date check as `tasks_create`.
   - `tasks_delete`: DELETE, 404 → "No task with that id".
   - `tasks_get`: read-only, for the lookup.
2. **Risk rules** (ask first): `policy.ts` and `policy.test.ts`. `needsApproval` gets the tool name as a third argument, so its one caller in `agent-loop.ts` changes too.
3. **Name the item on the card.** `tasks_complete` benefits at once, so this can be tested before the new tools are switched on:
   - `src/lib/mcp/target.ts` + `target.test.ts`: which lookup a call needs, its result → `target`, and the call itself with the 5 s limit (tested with a fake session).
   - `stream/types.ts`: the `target` kind, and `display` on `approval-required`.
   - `agent-loop.ts`: look up before sending `approval-required`; keep the item when a tool has no result card.
   - `display.ts`: `summarizeCall` takes the item. `/c/[id]/page.tsx` passes the saved one.
   - `ChatView.tsx` and `ToolCard.tsx`: keep and show the item.
   Found by testing and fixed as two separate commits: a mode change now applies to a reply that is already running, and the reply is saved before the MCP connections close.
4. **Allowlist and words:**
   - `registry.ts` gets `update_event`, `delete_event`, `respond_to_event`, `tasks_update` and `tasks_delete`.
   - `display.ts`: `summarizeCall` for the new tools; a changed event or task reuses the events or tasks card.
   - `labels.ts`: names and `whoIsAffected` ("Any guests may get an email.").
   - Tests in `display.test.ts` and `labels.test.ts`.
5. **What the model and the user are told:**
   - `system-prompt.ts` still says "You can't change … or delete anything else". List the new abilities, and tell the model to find ids with `list_events` / `tasks_list` first.
   - `AllowAllWarning.tsx`: add editing and deleting, and say that a delete can't be undone.
   - `ModePicker.tsx`: Smart's hint "only changes that affect other people" is no longer exact: it also asks for deletes and every event edit.
6. **Docs:** the roadmap (S3 status and decisions, and S2 → Done, PR #22), the README tool table and its lines saying nothing can be deleted.

Not touched: `claimToolCall`, `settleToolCall`, the schema, `auth.ts`.

## Check by hand (test data only)
- "Move my 'Test S3' event to 4 PM" → a high-risk card with the title and the old and new time → Approve → the event moves in Google Calendar.
- Reload while that card waits → the same text, and Approve still works.
- Cancel a card without reloading → the line still names the item.
- Switch the mode during a reply, in a new chat and in an existing one → the next step of that reply uses the new mode.
- "Delete the task 'Test S3'" in Ask mode → a card with its title and due date → Cancel → the task is still there, and the cancelled line still names it.
- In Smart mode, editing your own task runs without a card. Deleting a task and editing an event ask.
- In Allow all, edits and deletes run without a card.
- Lookup failure: get a card for a task, delete that task in Google Tasks, then ask for the same change again → the card still appears and says the item couldn't be looked up.
- Recurring events: edit one instance, then the whole series. Write down what happens.
- The approval card never shows raw JSON as its main text.

## Risks
- The card appears a little later: one extra request, at most 5 s. Several cards in one reply are looked up at the same time.
- The card shows the item as it was at lookup. If it changes before Approve, the card is out of date, but the id still points to the same item.
- `get_event` is a preview API. If its fields change, the cards fall back to "couldn't be looked up".
