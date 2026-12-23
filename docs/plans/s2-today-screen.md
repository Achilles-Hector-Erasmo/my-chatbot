# Plan: S2 Today/Upcoming home screen
Branch `feat/today-screen` from `main`. No migration, no ask-first files, no new dependency. Written 2026-12-23.

## Decide before coding
1. **What "upcoming" means:** the next 7 days (recommended), or until the end of this week?
2. **Events too, or tasks only?** Recommended: both, as two short lists (tasks first). Events need one more Google call.
3. **Tasks without a due date:** hide them (recommended; "List my tasks" still shows them) or show them last?
4. **Clicking an item:** v1 does nothing, or puts "Reschedule <task>" in the message box? Recommended: nothing in v1.
5. **Time zone:** Manila for now (the server doesn't know the browser's zone on a page load). Per-user zones come later.

## How it fits
- `(chat)/page.tsx` renders `<ChatView initialMessages={[]} />`. It will also pass `emptyState={<Suspense fallback={…}><TodayPanel /></Suspense>}`.
- `ChatView` hands it to `MessageList`. When there are no messages, `MessageList` shows the panel above one or two chips. When the first message is sent, the panel goes away, as the chips do now.
- `TodayPanel` is an **async server component**: `requireUser()` → `getGoogleToken()` → tasks and events in parallel. It runs inside `<Suspense>` because the session is request data (Cache Components).
- No Gemini call, so it works when Gemini is down.

## Commits
1. **Shared Google Tasks reader.** Move the REST call and `toTask` from `src/mcp-server/tasks.ts` into `src/lib/google/tasks.ts` (`listTasks(token, { showCompleted })`). `tasks_list` calls it. The existing `tasks.test.ts` must still pass unchanged: that proves the move changed nothing.
2. **Grouping logic (pure).** Bring the shelved helpers over: `git checkout push-reminders -- src/lib/push/digest.ts src/lib/push/digest.test.ts` (`todayIn`, `countDue`). New `src/lib/today/agenda.ts`: `groupTasks(tasks, today, days = 7)` → `{ overdue, today, upcoming }`, sorted by date, completed and undated tasks left out, with tests (empty, all three groups, Google's `…T00:00:00.000Z` dates, a month boundary).
3. **Calendar reader.** `src/lib/google/calendar.ts`: `listEvents(token, from, to)` calls Calendar REST `events.list` on `primary` with `singleEvents=true`, `orderBy=startTime`, `maxResults=20` and a 10 s timeout. The scope `calendar.events` already allows reading. Map to the existing `events` display type, so the `EventList` card can be reused.
4. **The panel.** `src/components/today/TodayPanel.tsx` (server):
   - Headings "Overdue", "Today", "Next 7 days", each with at most 5 items and "+N more".
   - Use the `warn` token for overdue, never a hard-coded colour.
   - Empty states:
     - no Google token: "Connect Google to see your tasks" plus a sign-out hint
     - a Google error: "Couldn't load your tasks right now." The chat still works.
     - nothing due: "Nothing due in the next 7 days."
   - A skeleton fallback the same height, so nothing jumps.
5. **Wire it in** (`page.tsx`, `ChatView.tsx`, `MessageList.tsx`): the `emptyState` prop, and keep two chips ("List my tasks", "What's on my calendar this week?").
6. **Docs:** S2 status in the roadmap; README "How it fits together" gets one line about the panel.

## Check by hand
- With tasks that are overdue, due today and due in 3 days: each sits in the right group.
- Set `GEMINI_MODELS` to a model that doesn't exist: the panel still loads.
- Sign in with a Google account that has nothing due: the "nothing due" text shows.
- Phone width: the panel scrolls, and the message box stays at the bottom.
- The first load shows the skeleton, then the lists. Nothing jumps.

## Risks
- Two Google calls on every new-chat page load. If it feels slow, cache per user for 60 s later; not in v1.
- `account` tokens expire after 7 days in Testing mode: the "Connect Google" state is the normal case for testers, so make it look intentional.
