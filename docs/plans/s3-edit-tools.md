# Plan: S3 AI edits tasks and events
Branch `feat/edit-tools` from `main`. No migration. **Touches `src/lib/mcp/policy.ts`: ask first.** Written 2026-12-23.

## The catch found while planning
Google's Calendar MCP tools take only an `eventId` (from `docs/mcp-tools-snapshot.json`):
- `update_event`: `eventId` plus the changed fields, and `addedAttendees` / `removedAttendeeEmails`. `notificationLevel` defaults to `ALL`.
- `delete_event`: `eventId`, `calendarId`, `notificationLevel` (default `ALL`). Marked `destructiveHint: true`.
- `respond_to_event`: `eventId`, `responseStatus`, an optional comment. `notificationLevel` defaults to `EXTERNAL_ONLY`, so it tells the organizer.

So `classifyRisk(tool, args)` **can't see whether the existing event has guests**, and the approval card can only show an id, not the event's title.

## Decide before coding
1. **How to rate event edits.** Pick one:
   - **A. Always high (recommended for v1):** `update_event`, `delete_event` and `respond_to_event` are high risk. It's simple and safe. The cost: Smart mode asks even for your own guest-less events.
   - **B. Look the event up first:** before classifying, the agent loop calls `get_event` (read-only). The result gives the title for the card and whether there are guests, so the risk is exact. The cost: an extra call, and `classifyRisk` gains a third argument (the existing event). That touches `agent-loop.ts` and `policy.ts`.
2. **Deletes in Allow all:** should `delete_event` and `tasks_delete` still ask? A yes changes what "Allow all" means, and the warning dialog's text must say so.
3. **Task edits:** `tasks_update` (title, notes, due) and `tasks_delete`. Low risk, because they're only the user's data? Deletes can't be undone (Google Tasks has no trash through the API).
4. **Moving a task between lists:** out of scope (only `@default` is used today).

## Commits (assuming 1A)
1. **Task tools** in `src/mcp-server/tasks.ts`: `tasks_update` (PATCH: only the fields given, the same date check as `tasks_create`) and `tasks_delete` (DELETE, 404 → "No task with that id"). Tests in `tasks.test.ts` with the fake `fetch`, as for `tasks_complete`.
2. **Risk rules** (ask first): `policy.ts` and `policy.test.ts` get the new rows for every tool × the three modes, plus the delete-in-Allow-all rule if decision 2 is yes.
3. **Allowlist and words:**
   - `registry.ts` gets `update_event`, `delete_event`, `respond_to_event`, `tasks_update` and `tasks_delete`.
   - `display.ts`: `summarizeCall` (for example "Delete the event abc123 (guests are told)", "Rename the task to …") and `toDisplay` (a changed task reuses the tasks card).
   - `labels.ts`: names and `whoIsAffected`.
   - Tests in `display.test.ts` and `labels.test.ts`.
4. **What the model and the user are told:**
   - `system-prompt.ts` lines 28–29 still say "You can't change … or delete anything else". List the new abilities, and tell the model to find ids with `list_events` / `tasks_list` first.
   - `AllowAllWarning.tsx` lists what Allow all covers, so add editing and deleting.
5. **Docs:** the roadmap (S3 status and decisions) and the README tool table with risk levels.

## Check by hand (test data only)
- "Move my 'Test S3' event to 4 PM" → a high-risk card → Approve → the event moves in Google Calendar.
- "Delete the task 'Test S3'" → a card → Cancel → the task is still there.
- In Smart mode, editing your own task runs without a card. Editing an event asks (decision A).
- In Allow all, a delete asks or not, according to decision 2.
- The approval card never shows raw JSON as its main text.

## Risks
- With decision A, the card shows an event id, not its title. Gemini usually mentions the title in its reply, but the card can't trust that text. Decision B fixes it.
- Recurring events: `update_event` on one instance versus the whole series. Test it once and write down what happens.
