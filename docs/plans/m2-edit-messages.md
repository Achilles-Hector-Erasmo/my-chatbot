# Plan: M2 Edit messages, with branches (`<1/2>`)
Branch `feat/edit-messages`. **Needs a migration (ask first).** No ask-first files. Written 2026-12-29, updated the same day with the decisions. What was built is in the roadmap card.

## What the user gets
- An edit button on each of their own messages. It turns the message into a text box with **Send** and **Cancel**.
- Send makes a second version of the question, with a new reply below it. The old version and everything after it are kept.
- `<1/2>` under a question with more than one version. The arrows switch between them. The choice is saved, so a reload shows the same version.
- Gemini only sees the version on screen.

## Decided (2026-12-29)
1. Switching to another version doesn't expire a waiting approval card. It expires when the user sends or edits a message, in any version, as today.
2. Retry stays as it is, and there is no "Regenerate" button. After a Retry, Gemini sees which tools the cut-off reply already ran. In a new version it wouldn't, and could run them twice.
3. Gemini isn't told what already ran in the version that was edited away. Example: "Add a task for Monday" ran, and is edited to "for Tuesday": both tasks exist at the end.
4. The edit box warns before sending, in one line, only if an action ran after that question: "Actions that already ran won't be undone." No extra dialog.

Smaller choices:
- Any of the user's questions can be edited, not only the last one. Replies can't.
- No editing or switching while a reply is running: press Stop first.
- Sending the text unchanged only closes the box.
- Enter sends, Shift+Enter adds a line, Esc cancels.
- Switching to a version opens its newest conversation, if it has versions further down.
- Editing the first message doesn't rename the chat. Switching doesn't move the chat up in the sidebar.

## The design

### Tables (migration `0004`)
- `message.parent_id`: the message before this one. Empty for a first message. Two questions with the same parent are two versions.
- `conversation.active_leaf_id`: the last message of the version on screen.

Both are new, empty columns, so the live version keeps working after the migration. An index on `parent_id` keeps deleting a chat fast.

`active_leaf_id` has no foreign key: the two tables would point at each other. If it names a missing message, the newest message is used.

### Chats from before M2
The migration fills in nothing. An empty `active_leaf_id` means "an old chat": its messages are one line, in order of time, as today. The first new message in such a chat fills in the parents, in the same transaction.

Why not fill them in during the migration: until the merge, the live version keeps saving messages without a parent, so some would be missed.

### Sending and editing are the same request
`POST /api/chat` gets one new field, `parentId`: the message that the new question follows.

| The user | `parentId` |
|---|---|
| Sends a message | The last message on screen |
| Edits a question | The message before that question |
| Edits the first question | `null` |
| Has an old tab open from before the deployment | Missing: the server uses `active_leaf_id` |

The server checks that the message belongs to this chat. If it doesn't exist any more: "This chat has changed. Reload the page."

This also means Gemini always answers what is on screen. A second tab that shows an older state makes a new version, instead of adding to a conversation the user can't see.

### Switching
`POST /api/conversations/[id]/version` with the question's id saves the new `active_leaf_id` and returns the messages to show. It is refused while a reply is running in the chat, also one in another tab.

### Other places that change
- The `start` event also carries the question's id and the ids of its versions. Today the browser never learns the id of a question it just sent.
- After an approval, the reply continues with the messages before it in its own version. Today that is every earlier message in the chat (`src/app/api/tool-calls/[id]/route.ts`).
- Retry removes an empty reply only if nothing follows it.

## Commits
1. Migration and schema.
2. `src/lib/branches.ts`, pure, with tests: the line of messages up to one message, the versions of a question, the newest end of a version, and old chats.
3. The server follows the version: `startChat`, `startTurn`, both chat routes, the page. Nothing looks different yet.
4. Editing: the button, the text box, the warning.
5. Switching: the route and `<1/2>`.
6. Docs: roadmap (also C14 as Done, PR #30, confirmed on the live site), README.

## Rules to keep
- `claimToolCall`, `settleToolCall`, `policy.ts` and `auth.ts` stay as they are.
- One running reply per chat, across all versions.
- A new message or an edit skips every waiting approval in the chat, across all versions, as today.
- Every new query checks that the chat belongs to the user.
- If an edit fails before it is saved, the text stays on screen with Retry, and a reload shows the old version.

## Order of the migration
Drizzle names every column, so the new code fails on a database without them. Until the migration runs, `npm run dev` on this branch and a Vercel preview that uses the live database will not work. All tests use the throwaway database. So:
1. Build and test everything on the throwaway database.
2. Ask, then run `npm run db:migrate`, shortly before the merge.
3. Merge.

After the migration and before the merge, don't open the new version on the live database: a message that the old live version then adds to the same chat has no parent, and the new version wouldn't show it.

## Checks
- Unit tests: edit the first, a middle and the last question; versions inside versions; an old chat; a missing `active_leaf_id`.
- Throwaway Postgres: the migration on a database with chats in it, the first message in an old chat, another user's message as `parentId`, deleting a chat with versions.
- Browser, with a scripted Gemini: edit and switch, reload, Stop and Retry in a second version, an approval in each version, two tabs, and that Gemini receives only the version on screen.
- The existing chat, home screen and duplicate cases.

## Not in M2
- Retry as a new version, Regenerate, editing replies, deleting one version, comparing versions.
- Undoing actions, or telling Gemini about actions in another version.
- Typing "delete" before a delete runs: its own card (C15).
