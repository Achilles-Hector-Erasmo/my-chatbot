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
| 5 | M1 Reply survives closing the tab | **Done** (PR #24) | `feat/background-replies` | Yes | No |
| 6 | S1 Own task data | **Done** (PR #29) | `feat/own-task-data` | Yes | No |
| 7 | M2 Edit messages, with branches | In review (PR) | `feat/edit-messages` | Yes | No |
| 8 | C3 Reminders at an exact time | Needs answers | | Yes | No |
| – | C10 Answers when Gemini is slow to start | **Done** (PR #25) | `fix/slow-models` | No | No |
| – | C9 Retry keeps the same chat (bug) | **Done** (PR #26) | `fix/retry-same-chat` | No | No |
| – | C11 + C12 Keep trying while Gemini is busy | **Done** (PR #27) | `fix/keep-trying` | No | No |
| – | C13 Retry after a reload, with the reason | **Done** (PR #28) | `fix/retry-after-reload` | No | No |
| – | C14 Warn about a possible duplicate task | **Done** (PR #30) | `feat/duplicate-warning` | No | No |
| – | C15 Type "delete" before a delete runs | Needs answers | | No | Maybe: `policy.ts` |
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
- Decided: the panel asks Google for up to 100 tasks, only those due by day 7 (since S1: all open tasks). `tasks_list` still gives Gemini the first 50.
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
- Decided: a reply ends cleanly before Vercel's limit, in dev too, so its text and tool calls are saved (55 s of 60 s then, 285 s of 300 s since C12).
- Decided: a `streaming` reply with no heartbeat for 15 s shows as "(cut off)". The heartbeat only touches a reply that is still `streaming`, so a late one can't overwrite the finished reply.
- Decided: an empty reply is kept and labelled "(stopped)" or "(cut off)", so a question never stands alone. Retry replaces it.
- Decided: a message sent while a reply is running in that chat is refused ("A reply is still running. Wait or press Stop."). Checked and saved in one transaction, before waiting approvals are cancelled.
- Decided: a turn that pauses for an approval still ends the request.
- Decided: the browser polls `GET /api/messages/[id]`, not `router.refresh()`: `ChatView` ignores new props, and after a new chat's `replaceState` the router still thinks it is on "/".
- Order matters for any later column: run the migration before the new `schema.ts` is used, in dev or on the live site. Drizzle names every column on insert, so one missing column fails every message.
- Validated (2026-12-29): 14 cases on the production build in a real browser, with a throwaway database and scripted stand-ins for Gemini and the task tool: reload, closed tab, **New chat**, Stop, time limit, Retry, approvals (each tool ran once), a deleted chat, another user. Not yet seen: a full reply from the real Gemini in the signed-in app (see C10).
- To confirm on the live site after the merge: a reply finishes after the tab closes, and Stop ends it on the server.
- Accepted: if the server is killed before it can save (a crash, not the time limit), the text up to the last second is kept, but not which tools ran. The browser says to check before retrying.
- Later: Stop can't interrupt loading the tools at the start of a reply. If Google's servers hang, Stop can take up to about 30 s.
- Plan: docs/plans/m1-background-replies.md. Where it differs from this card, the card is right.

### C10 Answers when Gemini is slow to start
- Seen (2026-12-28): three messages in a row on the M1 branch ended at its 55 s limit with no text. Measured on 2026-12-29 with one or two tries each: the first model in `GEMINI_MODELS` needed 19 s and 33 s to start, the other two sent nothing within 50 s. A plain API request took under 0.5 s, so it isn't the connection.
- Cause: `walkModels` (`src/lib/ai/fallback.ts`) gave up on a model after 10 s and cancelled it, so the first model was dropped before it could answer.
- Done: a slow model keeps its chance. After 10 s without a first chunk the next model starts beside it. The first one to answer is used and the others are cancelled, so text from two models never mixes. A busy model (429/500/503/504) is still retried once, then the next one starts.
- Decided (2026-12-29): the extra free quota is accepted, up to one request per model for a slow message (two if a model is busy).
- Decided: an error that isn't "busy" (a bad key, an unknown model) starts no more models, but one that is already running may still answer.
- Limit: this applies to each step of a reply. A reply with several tool calls can still run into the 55 s limit when every step starts slowly.
- Tried with the real Gemini (2026-12-29, one short prompt, outside the app): the second and third models started at 10 s and 20 s, the first one answered at 21.4 s and was used.
- To confirm: a real reply in the signed-in app.

### C9 Retry keeps the same chat (bug)
- Seen (2026-12-28): in a new chat, when the first message fails with a 500, each Retry added another chat with the same name to the sidebar.
- Cause: `POST /api/chat` created the conversation first, but the browser learns its id only from the `conversation` event in the stream. If anything failed in between, the reply was a plain 500 without the id, so Retry started a new chat.
- Done: `startChat` saves the chat, its first message and the empty reply in one transaction, after the Google token is read. If it fails, nothing is saved, so a Retry starts clean.
- Decided (2026-12-29): a first message that fails and isn't retried leaves no chat in the sidebar. The text stays on screen with Retry until the page is left.
- Tested in a browser with a throwaway database that refuses the first two saves: chats after each try were 1, 2, 3 before the fix and 0, 0, 1 after it.
- Accepted: if the connection drops after the save but before the browser gets the chat's id, Retry still makes a second chat. Fixing that means letting the browser choose the id.

### C11 + C12 Keep trying while Gemini is busy
- Seen (2026-12-29): a reply ended at 55 s with no text. None of the three models sent anything within 95 s, and an hour later the first one answered in 6 s. Another model was silent for 285 s. So waiting on one request can be useless, while asking again later can work.
- C11 (found in a code review): after a backup model answered one step, the next steps skipped the models before it.
- Done: a reply may take 285 s instead of 55 s (`maxDuration = 300`, the most on Vercel Hobby, needs Fluid Compute). When every model was asked and none answered, they are asked again after 20, 30, 40… s. Older requests keep running, and the first to answer is used.
- Done: every step asks the model that answered last first, with all the others as backup, the preferred one first.
- Done: the chat shows "Gemini is busy. Still trying…", and the error says why it failed: busy, no answer in time, or today's free requests are used up. It also warns to check first if an action had started.
- Decided (2026-12-29): no paid tier and no Flash-Lite models, which are too weak for the MCP tools.
- Decided: at most 10 requests per step, because each one counts toward the free daily quota. A model whose daily quota is used up isn't asked again.
- If every model says "busy" at once, the reply ends after about 140 s, not 285 s: the 10 requests are used up.
- To confirm: the Vercel preview of the PR deploys with 300 s, and a real reply in the signed-in app.

### C13 Retry after a reload, with the reason
- Seen (asked for 2026-12-28): "(cut off)" showed no Retry after a reload, and no reason.
- Done: if the last reply of a chat was cut off, opening the chat shows why, with Retry. A reply the user stopped shows neither.
- Decided (2026-12-29): the reason is worked out from what is already saved (`whyCutOff` in `saved.ts`), so no migration. No model saved: "Gemini didn't answer." The server died: says to check first, because which tools ran is unknown. Otherwise "cut off before it finished", with the same warning if a tool that changes something had started.
- Limit: after a reload, "overloaded" and "daily limit used up" look the same. The exact error shows only while the page is open.
- Done: Retry after a reply with some text no longer saves the question twice. The partial reply stays, and Gemini gets the question again after it (`toGeminiContents`). Checked with the real Gemini.
- Chats that already hold a doubled question keep it.

### S1 Own task data
- Done: Neon keeps a copy of the user's open Google Tasks. The home screen shows it at once with "Updating…", then Google's list. If Google fails or access has expired, the copy stays, with its age: "Couldn't reach Google. Saved 2 hours ago." or "Saved 3 days ago. Sign in again to update."
- Why: in Testing mode Google access ends after 7 days, and C3's reminders run while nobody is signed in. Not for speed: it saves about 0.2 s.
- How: each load of the home screen reads all open tasks (`listOpenTasks`, 100 per page, 15 s for all pages). After the page is sent, `saveTasks` makes the copy equal to that list in one transaction (`compareTasks` in `src/lib/today/sync.ts`).
- Migration `0003` (applied 2026-12-29): `task` (Google id, title, due date) and `task_sync` (when the last saved read began). It only adds tables. Both are deleted with the user.
- Not touched: `auth.ts`, `policy.ts`, `claimToolCall`, `settleToolCall`.
- Decided (2026-12-29): a current copy of the open tasks, no change history. A completed or deleted task leaves the copy.
- Decided: the notes are not stored. Google stays the source of truth: only the sync writes the copy, never the assistant's tools.
- Decided: old tasks are shown when access has expired, with their age. Events aren't stored, so their card says "Sign in again to see your events."
- Decided: a failed or partial read changes nothing. A read that began before the last saved one is skipped, by the database's clock.
- Decided: without a copy (first visit, or the copy can't be read) the panel works as before.
- Decided: `connection()` keeps the panel out of the extra prerender Next makes after each page load. Without it, every load ran the panel's queries twice.
- Decided: a database error is logged without its values, because Drizzle's error text includes the task titles.
- Tested on the production build in a real browser, with a throwaway database and a scripted Google: 14 cases, among them 230 tasks, a failing second page, Google hanging and a failed save.
- Not tested: two real connections saving at the same moment, because the throwaway database has only one. An older read is skipped (tested). Test the waiting in C3, when a lost row would matter.
- To confirm on the live site after the merge: the saved list shows on the second visit.
- Limit: `getGoogleToken` gives the same answer for every failed refresh, so a short Google outage at that moment also says "Sign in again".
- Limit: the copy is only as new as the last visit to the home screen. Only the main task list is copied.
- Plan: docs/plans/s1-own-task-data.md. Where it differs from this card, the card is right.

### C14 Warn about a possible duplicate task
- Done: when the assistant wants to create a task and open tasks with that name exist, the approval card says so: "You already have an open task with this name (due Wed, Dec 30, 2026)." or "You already have 3 open tasks with this name (earliest due …)." It only warns: Approve and Cancel work as before.
- How: before the card is shown, `findDuplicate` (`src/lib/mcp/duplicate.ts`) calls `tasks_same_name` on our MCP server, which reads every page of open tasks and returns only the count and the earliest due date. The result is saved in `tool_call.display` as kind `duplicate`, so the warning survives a reload. No migration.
- Not touched: `auth.ts`, `policy.ts`, `claimToolCall`, `settleToolCall`.
- Decided (2026-12-29): the same name means the same after ignoring capitals, extra spaces, invisible characters and the two ways to store letters like "é". Another due date still warns, and the card shows the date.
- Decided: ask Google, not the S1 copy, which is only as new as the last visit to the home screen.
- Decided: Smart and Allow all create tasks without a card, so they don't check or warn. The warning only appears in Ask.
- Decided: if the check fails or takes more than 5 s, the card shows without a warning, and still asks.
- Decided: after the decision the card doesn't mention the old tasks, because the call wasn't about them.
- Decided: like `tasks_get`, `tasks_same_name` isn't on the allowlist, so Gemini never sees it.
- Tested on the production build in a real browser, with a throwaway database, a scripted Google and our real task tools: 8 cases, among them matches on page 2, a reload, Google failing and Google hanging.
- Confirmed on the live site (2026-12-29): the warning shows with the real Google Tasks.
- Limit: two new tasks with the same name in one reply give no warning, because neither is in Google yet when the cards are made.
- Limit: the warning is from the moment the card was made. It isn't checked again before Approve.
- Limit: only the main task list is checked, and each new task's card reads the whole list again.
- Not included: renaming a task to a name that already exists (`tasks_update`).

### M2 Edit messages, with branches (`<1/2>`)
- Done: a pencil on each of the user's messages turns it into a text box. Sending makes a second version with its own reply, and the old one is kept. `‹ 1/2 ›` below the question switches between them, also after a reload.
- How: `message.parent_id` names the message before, so the messages form a tree, and `conversation.active_leaf_id` is the end of the version on screen. `src/lib/branches.ts` picks the messages of one version. The screen and Gemini get only those, also when a reply continues after an approval.
- An edit is an ordinary `POST /api/chat` with `parentId`, the message before the edited one. `POST /api/conversations/[id]/version` saves the choice of a version and returns its messages.
- Migration `0004` (not applied yet: run it shortly before the merge). It adds two empty columns, a foreign key and an index. Until then `npm run dev` on this branch, or a Vercel preview on the live database, fails.
- Chats from before M2 have no parents and are shown as one line. Their first new message fills the parents in, so the migration changes no rows.
- Not touched: `auth.ts`, `policy.ts`, `claimToolCall`, `settleToolCall`.
- Decided (2026-12-29): switching versions doesn't expire a waiting approval. Sending or editing a message does, in every version, as today.
- Decided: Retry stays as it is and makes no version. No "Regenerate".
- Decided: Gemini isn't told what ran in another version. The edit box warns: "Actions that already ran won't be undone." It only does so if an action ran, or may have run, after that message.
- Decided: every message says which one it follows, so Gemini answers what is on screen. A tab that shows an older state starts a new version instead of continuing one the user can't see.
- Decided: one running reply per chat, across all versions. While one runs, editing and switching are off, or refused if it runs in another tab.
- Decided: unchanged text isn't sent again. Editing the first message doesn't rename the chat, and switching doesn't move it in the sidebar.
- Tested on the production build in a real browser, with a throwaway database and a scripted Gemini: 16 new cases, among them two tabs, a failed save, an approval in a second version, and a chat from before M2.
- Not tested: two real connections saving at the same moment (the throwaway database has only one), a touch screen, the real Gemini.
- To confirm on the live site after the merge: an old chat opens whole, and an edited message shows `‹ 2/2 ›`, also after a reload.
- Limit: Gemini doesn't know what another version did. In Ask, C14 warns if the new task has the same name.
- Limit: an edit that can't be saved hides the old version until the page is reloaded. The text stays, with Retry.
- Limit: the count of versions is from the last load. An edit in another tab shows after a reload or a switch.
- Not included: deleting or comparing versions, editing replies.
- Plan: docs/plans/m2-edit-messages.md. Where it differs from this card, the card is right.

### C15 Type "delete" before a delete runs
- Scope: a second confirmation when the assistant wants to delete a task or an event (`tasks_delete`, `delete_event`).
- Behavior: Approve on a delete card opens a second card that names the item. The delete runs only after the user types "delete" and confirms. Cancel deletes nothing.
- Boundaries: other approval cards stay as they are. No change to `claimToolCall` or `settleToolCall`.
- Done means: a delete can't run from the card with one click, and a wrong word keeps the button disabled.
- Open, with suggested answers in brackets:
  1. Allow all runs deletes without a card (decided in S3). Should they ask there too? (Yes: this is the case with no check at all. It changes `policy.ts`)
  2. Deleting a whole chat already asks once. Type "delete" there too? (No: only what the assistant deletes in Google)
  3. Capitals? (Ignored: "Delete" works too)
  4. Should the server check the typed word too? (No: it guards against a quick click. The server already runs only the stored input)

### C3 Reminders at an exact time
- From S1: a completed task leaves the `task` table, and comes back as a new row if it is reopened. A reminder time in that row would be lost, so decide where to keep it.
- From S1: the copy is only updated when the user opens the home screen, so a reminder job has to check with Google first, or accept old data.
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
