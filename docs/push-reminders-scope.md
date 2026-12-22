# Scope: push reminders ("what's due today") for my-chatbot

Status: **shelved (2026-12-22).** Step 1 (`digest.ts` + tests) is done on branch `push-reminders`, commit `24fdf10`, local only.
Resume after S2 (see docs/roadmap.md), together with the C3 answers. Written 2026-12-15.
Use this file as the context for the build session (prompt → context → agentic coding).

## Why
The panel's feedback asked for deadline notifications. A productivity assistant should remind the user, not only answer when it is opened. Desktop and Android work without a PWA manifest. iPhone needs one (push only works for apps added to the Home Screen); it is not in the repo yet.

## Branch
- Build on `push-reminders` (rebase it on `main` first). Nothing reaches `main` until the whole feature works.
- Ask before `npm run db:migrate`: `.env.local` may point at the same database as the live app.

## The MVP: one daily digest
Once a morning, each subscribed user gets one push, for example:
> **3 tasks due today, 1 overdue.** Tap to plan your day.

Tapping it opens the app (`/`). That's the whole feature.

**Why a daily digest, not exact-time alarms:**
- Google Tasks stores **date-only** due dates (`tasks.ts`: "only the date counts"), so there is no time to fire at.
- Vercel Hobby cron runs **at most once a day** (verify the current limit). A daily digest matches both.

## In scope (the parts)
1. **Service worker** `public/sw.js`: only `push` (show the notification) and `notificationclick` (focus or open `/`). **No caching and no offline mode**, so "no offline" stays true.
2. **"Turn on reminders" button** in the sidebar (near the profile):
   - the permission prompt must come from a click
   - registers `sw.js` and subscribes with the VAPID public key
   - shows "Reminders on" afterwards; a second click turns them off
3. **Table `push_subscription`** (new Drizzle migration):
   - columns: `id`, `user_id` → user (cascade delete), `endpoint` (unique), `p256dh`, `auth`, `created_at`
   - one row per device
4. **Routes:**
   - `POST /api/push` saves a subscription; `DELETE /api/push` removes it
   - both: session required (`getUser()`, 401 otherwise), Zod-validated body, a user can only touch their own rows
5. **Cron route `GET /api/cron/digest`:**
   - **only** runs with `Authorization: Bearer ${CRON_SECRET}` (Vercel sends this); 401 otherwise
   - for each user with a subscription:
     1. get a Google access token **without a request session**
     2. fetch open tasks (the same REST call as `tasks_list` in `src/mcp-server/tasks.ts`)
     3. count the tasks due today and overdue
     4. if the count is > 0, send one push to each of the user's devices
   - delete subscriptions that answer 404/410 (expired)
   - no Gemini call: the text is plain and deterministic (no AI cost, can't 504)
6. **`vercel.json`:** one cron, `0 0 * * *` (00:00 UTC = 08:00 Manila).
7. **Env** (add to `env.ts`, `.env.example`, the README and Vercel): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mailto: of the app owner), `CRON_SECRET`. The browser needs the public key, so expose it as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, or pass it from a server component.
8. **Dependency:** `web-push` (VAPID signing and payload encryption). Writing that by hand is not lean.
9. **Demo aid:** a "Send test reminder" action that pushes the digest to the current user right away. A cron can't be shown live. Signed-in user only, their own devices only.

## Out of scope (boundaries)
- Exact-time alarms, snooze, per-task reminder settings
- Calendar event reminders: Google Calendar already notifies for events; the bot's created events get Google's default reminders
- Email or SMS reminders
- Offline caching, background sync
- Gemini in the reminder text
- Kanban, Gantt/WBS, own task tables (a separate roadmap item)

## Known risks (check these first, before writing code)
1. **Offline Google token.** `getGoogleToken()` in `src/lib/google.ts` uses `headers()` (the request session). The cron has no session. Check the installed Better Auth docs for getting an access token by `userId`/`accountId` server-side, or refresh with the stored (encrypted) refresh token.
   - Facts: `accessType: "offline"` and `encryptOAuthTokens: true` are already set in `src/lib/auth.ts`.
2. **Testing-mode refresh tokens die after 7 days** (Google OAuth app not published). The digest stops for users who haven't signed in for 7 days. Acceptable for the demo; document it.
3. **iPhone:** push only works after "Add to Home Screen" (iOS 16.4+).
4. **Permission UX:** never ask on page load; only after the button click.
5. **Security:** the cron route must be secret-protected, and subscription routes must check ownership. The push payload contains counts only, no task titles (it passes through the browser vendor's push service).

## Rules that still apply
- Follow AGENTS.md: read `node_modules/next/dist/docs/` before writing route handlers or cron config.
- Don't touch auth config, the approval claim logic or the risk policy rules.
- Small commits, one concern each. Run `npm test`, `npm run lint` and `npx tsc --noEmit` after each.
- Pure logic (the digest counting and text) goes in its own module with unit tests, e.g. `src/lib/push/digest.ts` + `digest.test.ts`.
- Working mode: Claude builds and verifies in the scratch copy; the user reviews, pastes and commits.

## Done means
1. A subscribed device gets "N tasks due today…" when the test action runs, and also via the cron route called with the secret.
2. "Turn reminders off" stops them, and the row is deleted.
3. The cron route without the secret returns 401.
4. Tests for the digest text and counting pass, plus all existing tests.
5. Nothing on the existing chat flow changed.

## Suggested build order (one commit each)
1. `digest.ts` + tests (pure: tasks → counts → notification text)
2. migration + `push_subscription` table + queries
3. env keys + `web-push` + the subscribe/unsubscribe routes
4. `sw.js` + the "Turn on reminders" button
5. cron route + `vercel.json` + the test action
6. README + `.env.example`
