# Plan: C6 Rename chats
Branch `feat/rename-chats` from `main`. No migration, no ask-first files. Written 2026-12-23.

## Decide before coding
1. **Duplicate names:** allow them (recommended; ChatGPT, Claude and Gemini do) or refuse them? Refusing costs a query per rename, can race between two tabs, and needs an error message.
2. **Menu style:** a small disclosure menu like `ModePicker` (button + list of buttons, outside click and Esc close it), not the full ARIA `role="menu"` pattern, which needs arrow-key handling. Recommended: the disclosure, because the codebase already has one.

## What exists
- `PATCH /api/conversations/[id]` accepts `{ title }`: Zod `trim().min(1).max(100)`, owner check, 404 for others ([route](../../src/app/api/conversations/[id]/route.ts)).
- `ConversationLinks.tsx` shows one trash button per row (hover on mouse, always on touch, 44 px) and deletes after `window.confirm`.
- `AllowAllWarning.tsx` is the house pattern for a native `<dialog>` with `showModal()`.

## Commits
1. **Title rule (server and client share it).** New `src/lib/title.ts`: `cleanTitle(raw)` removes invisible format characters (`\p{Cf}`, such as U+200B and U+FEFF), turns runs of whitespace into one space, trims, and returns `null` when nothing visible is left, else at most 100 characters. Tests in `title.test.ts`: plain, padded, only spaces, only U+200B, mixed, 150 characters, emoji kept. The PATCH route runs `cleanTitle` and answers 400 "The name can't be empty." for `null`.
2. **⋮ menu and inline rename** in `ConversationLinks.tsx`:
   - The trash button becomes ⋮ (same size and hover rules), with `aria-haspopup`, `aria-expanded` and the label "Options for <title>". The menu has Rename and Delete.
   - Close the menu when the page is hidden by Activity (a `useLayoutEffect` cleanup; see `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`).
   - Rename swaps the link for an `<input>` with the current title, selected. Enter or blur saves, Esc cancels, and focus returns to ⋮.
   - The list updates at once. If PATCH fails, put the old title back and show the error under the row.
   - Add a `PencilIcon` and a `MoreIcon` to `src/components/ui/icons.tsx`.
3. **Delete in a `<dialog>`:** new `ConfirmDialog.tsx` (title, text, a danger button, Cancel focused first) in the same style as `AllowAllWarning`. It replaces `window.confirm`. Keep `AllowAllWarning` as it is: refactoring it is not this batch.
4. **Docs:** C6 status in `docs/roadmap.md`, and mark C8 as done (merged in PR #19).

## Check by hand (`npm run dev`)
- Rename with Enter, with a click elsewhere, and cancel with Esc. The new name survives a reload.
- "   " and a name of only U+200B are refused; the old name stays.
- With the network offline, renaming shows the error and keeps the old name.
- Delete opens the dialog. Esc and Cancel keep the chat, Delete removes it, and deleting the open chat goes to `/`.
- Keyboard only: Tab to ⋮, open it, choose Rename, type, Enter. The focus ring is visible all the way.
- Phone width (375 px): ⋮ is 44 px and always visible. The menu stays on screen inside the drawer.
