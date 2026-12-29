# Roadmap and status
Last updated: 2026-12-29. Update this file in the same PR as the change it describes.
Detailed plans for the next batches (files, commits, checks, decisions): `docs/plans/`. Read the card's plan before starting it.

## Where things stand
- `main` is the presented version (tag `presentation-12-17-2026`), live on Vercel. It meets the original brief.
- Next: the panel's feedback, which asks for a tasks-first app for students, delivered in small batches in the order below.
- Out of scope for now: Kanban, Gantt/WBS, projects, a PWA (only iPhone push needs one), sending email (Gmail MCP has no send tool).

## Build order
| # | Card | Status | Branch | New migration? | Ask-first files? |
|---|---|---|---|---|---|
| 1 | C8 Clear tool errors and cut-off replies | **Done** (PR #19) | `fix/tool-states` | No | No |
| 2 | C6 Rename chats | **Done** (PR #21) | `feat/rename-chats` | No | No |
| 3 | S2 Today/Upcoming home screen | **Done** (PR #22) | `feat/today-screen` | No | No |
| 4 | S3 AI edits tasks and events | **Done** (PR #23) | `feat/edit-tools` | No | Yes: `policy.ts` |
| 5 | M1 Reply survives closing the tab | In review (PR) | `feat/background-replies` | Yes | No |
| 6 | S1 Own task data | Planned | | Yes | No |
| 7 | M2 Edit messages, with branches | Planned | | Yes | No |
| 8 | C3 Reminders at an exact time | Needs answers | | Yes | No |
| – | C10 Answers when Gemini is slow to start | **Next**, before M1 is merged | `fix/slow-models` | No | No |
| – | C9 Retry keeps the same chat (bug) | To do, separate session | `fix/retry-same-chat` | No expected | No |
| – | Push reminders (daily digest) | **Shelved** | | Yes | No |

Why this order: the smallest and safest first, the most visible value for students next, and the schema changes last.

## Cards

### C8 Clear tool errors and cut-off replies (batch 1)
- Done in four commits: `src/lib/mcp/tool-errors.ts` replaces "Unknown tool" with the real reason (no Google connection, not allowed, not loaded, timed out). A call left `running` shows "⚠ cut off before it finished. Check whether it ran." A stream that ends without "done", when nobody pressed Stop, shows "(cut off)" with Retry.
- Not touched: `claimToolCall`, `settleToolCall`, `policy.ts`, the schema.
- Decided (2026-12-22): after a cut-off, Retry stays, but if a tool that changes something had started, the card says "Some actions may already have run. Check them before retrying." Retrying could otherwise repeat it, because a cut-off turn wasn't saved and Gemini didn't see the call (since M1, only after a crash).
- Decided: a cut-off approval stream has no Retry (an approval can't be decided twice), so it says "Reload to see what was saved."
- Fixed by M1: on page load, an approved call that is still running shows as running, not as cut off.
- The end-of-stream rules live in `status.ts` (`endWithoutDone`, `cutOffText`, `isAction`) and the saved-row mapping in `labels.ts` (`savedToolState`), with tests.
- Later: "not available right now. Try again in a minute." is also shown when Discord isn't set up, where waiting won't help.
- Later: C8b shows tool cards and text in the order they happened (render from `message.parts`). C8c adds Gemini thought summaries (`includeThoughts`), collapsed and never saved as the reply.

### C6 Rename chats (batch 2)
- Done: a ⋮ button per row opens a menu with Rename and Delete. Rename edits inline: Enter or leaving the box saves, Esc cancels. The new name shows at once and is undone, with a message under the row, if the request fails. Delete asks in `ConfirmDialog.tsx`.
- The name rule is `cleanTitle` in `src/lib/title.ts`, shared by the rename box and `PATCH /api/conversations/[id]`: removes invisible characters, refuses a name with nothing visible, cuts at 100 characters.
- Decided (2026-12-23): duplicate names are allowed, as in ChatGPT, Claude and Gemini.
- Decided: the menu is a plain list of buttons like `ModePicker`, not the ARIA `role="menu"` pattern. It is a native popover, because the scrolling list would cut off an ordinary one. Browsers without CSS anchor positioning show it in the middle of the screen.
- Decided: invisible characters that join emoji or spell flags are kept (👨‍👩‍👧 would become three people), so not all of `\p{Cf}` is removed.
- Decided: renaming doesn't change `updatedAt`, so the chat keeps its place in the list.
- Later: a failed delete still uses `window.alert`.
- Plan: docs/plans/c6-rename-chats.md

### S2 Today/Upcoming home screen (batch 3)
- Done: an empty chat shows two short lists, tasks first: overdue, today and the next 7 days, then the events of the same days. The message box stays below, with two chips ("List my tasks", "What's on my calendar this week?").
- `TodayPanel.tsx` is a server component inside `<Suspense>` that reads Google directly: no Gemini call, so it works when Gemini is down. The grouping is in `src/lib/today/agenda.ts`, the Google calls in `src/lib/google/` (`tasks.ts` is shared with the MCP tools).
- Decided (2026-12-23): "upcoming" = the next 7 days. Tasks and events, as two lists. Tasks without a due date are hidden. Clicking an item does nothing in version 1, so events have no link here. Time zone: Manila.
- Decided: an event that has already ended today is left out; one still going on is shown.
- Decided: the panel asks Google for up to 100 tasks, only those due by day 7. `tasks_list` still gives Gemini the first 50.
- Decided: if only one of the two Google calls fails, the other list still shows. No token, or a 401 from Google, shows "Connect Google to see your tasks and events".
- Decided: only the panel scrolls, and the chips sit right above the message box, so nothing there moves when the lists load. The cards themselves grow if a list is longer than the skeleton.
- Later: two Google calls on every new chat. If that feels slow, cache them per user for 60 s.
- Later: only the main task list and the main calendar are read.
- Plan: docs/plans/s2-today-screen.md

### S3 AI edits tasks and events (batch 4)
- Done: the assistant can change, delete and answer events (`update_event`, `delete_event`, `respond_to_event` on Google's Calendar MCP), and change and delete tasks (`tasks_update`, `tasks_delete` in `src/mcp-server/tasks.ts`).
- An approval card names the item, for example `Delete the task "Test S3" (due Wed, Dec 30, 2026)`. `src/lib/mcp/target.ts` looks it up before asking (5 s at most) and saves it in `tool_call.display`, so the card survives a reload. No migration.
- Decided (2026-12-23): event edits are always high risk, because the tools take only an event id and guests may get an email.
- Decided (2026-12-28): deletes ask in Ask and Smart, and run without asking in Allow all. `tasks_update` and `tasks_delete` are low risk.
- Decided: if the lookup fails, the card still asks and says the item couldn't be looked up. A call that needs no approval isn't looked up.
- Decided: `tasks_get` exists only for this lookup. It isn't on the allowlist, so Gemini never sees it.
- Decided: dates on approval cards always show the year, so a wrong year can be seen.
- Fixed along the way: changing the mode now affects a reply that is already running, from its next step. The reply is saved before the MCP connections close, so one that hangs can't delay the save.
- Not possible yet: moving a task between lists, removing a task's due date.
- Later: after Stop, a card can stay on screen when several calls were being prepared. Approving it only says "Not found".
- Later: the cards for creating tasks, events, drafts and Discord posts still show the model's text uncleaned, and cut at 200 characters without "…".
- Later: the card doesn't say when guests will not be told (`notificationLevel: "NONE"`). It is under "Exact details".
- Plan: docs/plans/s3-edit-tools.md

### M1 Reply survives closing the tab (batch 5)
- Done: a reply runs on the server until it ends, whatever the browser does (reload, closed tab, **New chat**, lost connection). Coming back shows the text so far and "Still working…", refreshed every 2 s while the tab is visible. The same goes for a reply that continues after an approval.
- How: `startTurn` saves the question and an empty `streaming` reply before Gemini is asked. `keepAlive` (`src/lib/ai/keep-alive.ts`) then makes one small database write per second: it saves the text so far, renews `heartbeat_at` and reads the Stop request. `after()` keeps the function alive. `finishTurn` saves the end.
- Migration `0002` (applied 2026-12-28): `streaming` in `message_status`, plus `heartbeat_at` and `cancel_requested_at` on `message`.
- Not touched: `claimToolCall`, `settleToolCall`, `policy.ts`.
- Measured before (2026-12-28, `npm run dev`): alt-tab, minimizing and switching from an existing chat already worked. A reload, closing the tab or **New chat** cut the reply off, and if no text had arrived yet, only the question was left. One 2,500-word reply took 147 s.
- Decided (2026-12-28): website on a computer only for now. Phone lock and app switching are not measured.
- Decided: closing the tab cancels nothing. In Allow all, tools keep running; only Stop, deleting the chat or the time limit ends them.
- Decided: Stop is a request of its own (`POST /api/chat/stop`) and takes about a second. The stream sends the reply's id first, so a brand-new chat can be stopped too.
- Decided: a reply ends cleanly at 55 s, in dev too, so its text and tool calls are saved before Vercel's 60 s limit.
- Decided: a `streaming` reply with no heartbeat for 15 s shows as "(cut off)". The heartbeat only touches a reply that is still `streaming`, so a late one can't overwrite the finished reply.
- Decided: an empty reply is kept and labelled "(stopped)" or "(cut off)", so a question never stands alone. Retry replaces it.
- Decided: a message sent while a reply is running in that chat is refused ("A reply is still running. Wait or press Stop."). Checked and saved in one transaction, before waiting approvals are cancelled.
- Decided: a turn that pauses for an approval still ends the request.
- Decided: the browser polls `GET /api/messages/[id]`, not `router.refresh()`: `ChatView` ignores new props, and after a new chat's `replaceState` the router still thinks it is on "/".
- Order matters for any later column: run the migration before the new `schema.ts` is used, in dev or on the live site. Drizzle names every column on insert, so one missing column fails every message.
- Validated (2026-12-29): 14 cases on the production build in a real browser, with a throwaway database and scripted stand-ins for Gemini and the task tool: reload, closed tab, **New chat**, Stop, time limit, Retry, approvals (each tool ran once), a deleted chat, another user. Not yet seen: a full reply from the real Gemini in the signed-in app (see C10).
- To confirm on the live site after the merge: a reply finishes after the tab closes, and Stop ends it on the server.
- Accepted: if the server is killed before it can save (a crash, not the time limit), the text up to the last second is kept, but not which tools ran. The browser says to check before retrying.
- Later (asked for 2026-12-28): a reply that shows "(cut off)" needs a Retry button after a reload too. Today Retry only appears if the page was open when the reply ended. Keep the warning that some actions may already have run.
- Later: Retry after a reply with some text saves the question again, so a reload shows it twice.
- Plan: docs/plans/m1-background-replies.md. Where it differs from this card, the card is right.

### C10 Answers when Gemini is slow to start
- Seen (2026-12-28): three messages in a row ended as "(cut off)" at 55 s with no text. Measured on 2026-12-29 with one or two tries each: the first model in `GEMINI_MODELS` needed 19 s and 33 s to start, the other two sent nothing within 50 s. A plain API request took under 0.5 s, so it isn't the connection.
- Cause: `walkModels` (`src/lib/ai/fallback.ts`) gives up on a model after 10 s and cancels it. The first model is dropped before it answers, then the second, and the last one gets the 35 s that are left. Not caused by M1: replies took up to 343 s on 2026-12-28 before it.
- Scope: a slow model keeps its chance. After 10 s the next model starts too, and the first one to answer is used; the others are cancelled.
- Boundaries: a busy model (429/500/503/504) is still retried once and then skipped. Text from two models must never mix. Stop and the 55 s limit still end everything.
- Done means: tests with fake models where the first starts after 20 s and the others never do, and the reply comes from the first. Then a real reply in the signed-in app.
- Open: this uses more of the free quota, up to one request per model for a slow message. Is that acceptable, or should the 10 s limit just be longer?
- Until then, for testing: leave only one model in `GEMINI_MODELS` (the last one has no 10 s limit) and restart the server.

### C9 Retry keeps the same chat (bug)
- Seen (2026-12-28): in a new chat, when the first message fails with a 500, each Retry adds another chat with the same name to the sidebar.
- Cause: `POST /api/chat` creates the conversation first, but the browser learns its id only from the `conversation` event in the stream. If anything fails in between (saving the message, reading the history, getting the Google token), the reply is a plain 500 without the id, so Retry starts a new chat.
- Scope: a first message that fails and is retried, however many times, leaves one chat in the sidebar.
- Boundaries: Retry must not save the question twice (`isRepeatOf`), and must still refuse a chat that belongs to someone else.
- Done means: a route test where the first save fails and the retry succeeds ends with one conversation and one user message.
- Open: how to fix it: send the id with the error, create the chat and its first message in one transaction, or let the browser choose the id? After a failure with no retry, should the chat stay in the sidebar or not?

### C10 Answers when Gemini is slow to start
- Seen (2026-12-28): three messages in a row on the M1 branch ended at its 55 s limit with no text. Measured on 2026-12-29 with one or two tries each: the first model in `GEMINI_MODELS` needed 19 s and 33 s to start, the other two sent nothing within 50 s. A plain API request took under 0.5 s, so it isn't the connection.
- Cause: `walkModels` (`src/lib/ai/fallback.ts`) gave up on a model after 10 s and cancelled it, so the first model was dropped before it could answer.
- Done: a slow model keeps its chance. After 10 s without a first chunk the next model starts beside it. The first one to answer is used and the others are cancelled, so text from two models never mixes. A busy model (429/500/503/504) is still retried once, then the next one starts.
- Decided (2026-12-29): the extra free quota is accepted, up to one request per model for a slow message (two if a model is busy).
- Decided: an error that isn't "busy" (a bad key, an unknown model) starts no more models, but one that is already running may still answer.
- Limit: this applies to each step of a reply. A reply with several tool calls can still run into the 60 s limit when every step starts slowly.
- Tried with the real Gemini (2026-12-29, one short prompt, outside the app): the second and third models started at 10 s and 20 s, the first one answered at 21.4 s and was used.
- To confirm: a real reply in the signed-in app.

### S1 Own task data
- A Neon copy of the user's Google Tasks: faster S2, a place for C3's reminder time, a change history.
- Risk: two sources of truth. The Tasks API has no change notifications, so re-read on page load or on a schedule with `updatedMin`.
- Open: a current copy (one row per Google task, updated in place) or an append-only change log? Duplicates: warn, don't refuse.

### M2 Edit messages, with branches (`<1/2>`)
- `message.parent_id` (a tree) plus an active leaf per conversation. History sent to Gemini follows only the active path.
- A branch does not undo actions that already ran (tasks, events, Discord posts); say so in the UI. Expire approvals waiting on an inactive branch.

### C3 Reminders at an exact time
- Facts: Google Tasks stores a due *date* only. Hobby cron runs once a day, so minute-level timing needs an outside scheduler (Upstash QStash, or a Vercel Pro cron). Google Calendar already reminds about events.
- Open, with suggested answers in brackets:
  1. What gets reminded: tasks, events, or both? (Tasks)
  2. Who sets the time: the user per task, a default, or the AI from "remind me at 3 PM"? (A daily default first)
  3. How exact: to the minute, or within 15 minutes? (15 minutes)
  4. Where: push, Discord DM, or email? (Push, building on the shelved digest)
  5. If the task is done before the time? (Skip it silently)
  6. Snooze or repeat? (Not in version 1)
  7. Time zone: Manila, or per user? (Manila for now)

### Push reminders (shelved)
- `src/lib/push/digest.ts` and its tests are on `main` (commit `24fdf10`; pure: tasks → counts → notification text). S2 uses its `todayIn`. Nothing else was built.
- Full scope: docs/push-reminders-scope.md (service worker, subscribe button, `push_subscription` table, daily cron, `web-push`).
- Resume after S2, together with the C3 answers.

## Housekeeping
- Rotate the Discord bot token and the Neon database password.
- Google OAuth is in Testing mode: test users are added by hand, and access expires after 7 days without signing in.
- Calendar and Gmail MCP are Developer Preview: only users in the enrolled Workspace domain can use them.

## Card template
```
### <ID> <Name>
- Scope: what it includes.
- Behavior: what the user does → what happens, including empty and error cases.
- Boundaries: what it must not do or touch.
- Done means: how we know it works.
- Open: questions to answer before coding.
```
