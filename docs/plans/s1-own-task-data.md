# Plan: S1 Own task data
Branch `feat/own-task-data`. **Needs a migration (ask first).** No ask-first files. Written 2026-12-29, updated the same day with what was built.

## Why build it
- **The home screen keeps working without Google.** In Testing mode, Google access ends after 7 days without signing in. Today the panel then shows only "Connect Google". With a copy it shows the last known tasks.
- **C3 needs it.** A reminder job runs while nobody is signed in, and Google has no field for a reminder time.
- **Not for speed.** Measured on 2026-12-29 from the development PC: a warm database query takes about 57 ms, a call to Google Tasks at least 230 ms. That saves about 0.2 s.

## The design
- **Google stays the source of truth.** Only one function writes the copy: the sync. Tools never write it, so the two can't disagree for longer than one page load.
- **A current copy of the open tasks.** One row per open task. A completed or deleted task leaves the copy. No change history.
- **Read everything, every time.** The sync reads all open tasks (`listOpenTasks`: one call per 100, 15 s for all of them), then updates, adds and removes rows in one transaction. No `updatedMin`: reading only the changes saves nothing at this size, and can miss a task that moved to another list.
- **When:** each time the home screen loads. No schedule.
- **What is stored:** the task's Google id, title and due date. Not the notes.

### Tables (migration `0003`)
- `task`: `user_id`, `google_id`, `title`, `due` (date, may be empty), `created_at`. Primary key: `user_id` + `google_id`. Deleted with the user.
- `task_sync`: `user_id` (primary key), `synced_at` (when the read from Google began). Says how old the copy is, also when there are no tasks.

It only adds tables, so the version that is live keeps working after the migration runs.

### The home screen
| Situation | Tasks card |
|---|---|
| Normal | The copy at once with "Updating…" next to the heading, then the fresh list from Google |
| First visit, no copy yet | The skeleton, then the fresh list (as today) |
| Google fails | The copy, with "Couldn't reach Google. Saved 2 hours ago." |
| Google access expired | The copy, with "Saved 3 days ago. Sign in again to update." |
| Google fails and there is no copy | As today |

The copy shows before the Google token is checked, because an expired token is refreshed first, and that is a call to Google too.

Events still come from Google only. When access has expired and there is a copy, their card says "Sign in again to see your events." This is server streaming (`<Suspense>` with the saved list as its fallback), so no new client JavaScript.

## Commits
1. Migration and schema. Show the SQL, ask before `db:migrate`, and use the new `schema.ts` only after it ran.
2. The sync: a pure function that compares Google's list with the copy (`src/lib/today/sync.ts`, with tests), paging in a new `listOpenTasks`, and the queries. `listTasks` keeps the first 50 for Gemini's `tasks_list`.
3. The home screen: saved list first, then fresh, and the "Saved …" notes.
4. Docs: roadmap, README (what is stored, the error table).

## Rules to keep
- Remove rows only after every page from Google was read. A failed or partial read changes nothing.
- Two syncs at once: one statement (insert the user's `task_sync` row, or update it only if this read began later) locks the row and skips an older read. It also works on a first visit, when there is no row to lock yet.
- Every query filters by `user_id`.
- Saving the copy must not delay or break the page: it runs in `after()`, and an error is only logged, without the task titles. If the copy can't be read, the page acts as if there is none.

## Checks
- Unit tests for the comparison: added, changed, completed, deleted, empty list, more than 100 tasks.
- A throwaway Postgres: ten syncs started together, another user's tasks untouched, a deleted user. It has one real connection, so the lock's waiting isn't tested.
- The browser run with a scripted Google Tasks: every row of the table above.

## Decided (2026-12-29)
1. Current copy or change log? Current copy.
2. Store the notes too? No: less private data, and the home screen doesn't show them.
3. "Duplicates: warn" from the card: part of S1? No, its own small card (C14). It belongs on the approval card for new tasks, not on the home screen.
4. Show old tasks when Google access has expired? Yes, with their age.

## Not in S1
- The reminder time: C3 adds that column.
- The assistant's `tasks_list` still asks Google, so it always has current ids.
- Lists other than the main one.
