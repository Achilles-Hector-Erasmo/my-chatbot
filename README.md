# my-chatbot: AI productivity assistant with MCP tools

A chat app where Google Gemini reads and manages your **Google Calendar, Gmail and Google Tasks**, and posts to approved **Discord** channels, all through **MCP (Model Context Protocol) tools**. Every change goes through an approval step you control.

- Sign in with Google (Better Auth); each user sees only their own chats.
- A new chat opens with what's overdue, due today and coming up in the next 7 days (tasks and events). Your open tasks still show when Google can't be reached, with their age.
- Streaming chat with Gemini, saved conversation history (PostgreSQL + Drizzle ORM).
- A reply keeps running on the server if you reload or close the tab. Come back and it's there, or still being written.
- Edit any of your messages: the new version gets its own reply, the old one is kept, and `‹ 1/2 ›` switches between them.
- Tool results show as cards (events, emails, tasks, drafts, Discord posts).
- Approval modes: **Ask** (approve every change), **Smart** (approve deletes, event edits, and changes that affect other people), **Allow all** (with a warning).
- Approval cards name the event or task they change, with its date, and warn when a new task has the same name as an open one.

## How it fits together

```
Browser (Next.js + Tailwind)
   │  NDJSON stream
   ▼
Next.js server ── /api/chat ──► Gemini (function calling)
   │                 │
   │                 ├─► Google Calendar MCP (Google-hosted)   } user's Google OAuth token
   │                 ├─► Gmail MCP (Google-hosted)             }
   │                 └─► our MCP server /api/mcp ──► Google Tasks API (user's token)
   │                                             └─► Discord REST API (bot token, channel allowlist)
   ▼
PostgreSQL (Neon) via Drizzle: users, sessions, conversations, messages, tool calls (audit log), copy of open tasks
```

The home screen's Today panel (`src/components/today/TodayPanel.tsx`) reads Google Tasks and Google Calendar directly from the server, without Gemini or MCP, so it still loads when Gemini is down.

The panel shows a saved copy of your open tasks first, then replaces it with Google's list and saves that list (`src/lib/today/sync.ts`). Google stays the source of truth: only this sync writes the copy.

The messages of a chat form a tree: each one names the message before it, and the chat remembers which version is on screen (`src/lib/branches.ts`). Gemini gets only the messages of that version.

| Tool | Server | Risk |
|---|---|---|
| `list_events`, `get_event`, `search_events`, `list_calendars`, `suggest_time` | Google Calendar MCP | read-only |
| `search_threads`, `get_thread`, `get_message` | Gmail MCP | read-only |
| `tasks_list` | ours | read-only |
| `tasks_create`, `tasks_complete`, `tasks_update`, `create_draft` | ours / Gmail MCP | low |
| `tasks_delete` | ours | low, but Smart asks too (it can't be undone) |
| `create_event` | Google Calendar MCP | low; **high with guests** (they get an invitation) |
| `update_event`, `delete_event`, `respond_to_event` | Google Calendar MCP | high (guests or the organizer may get an email) |
| `discord_post` | ours | high |

Only these tools are shown to Gemini (allowlist in `src/lib/mcp/registry.ts`). Tools that send, label or delete email are never exposed. Our server also has `tasks_get` and `tasks_same_name`, which only the app uses for approval cards: to name a task, and to find open tasks with the same name. Gmail is **drafts only**: the user sends them from Gmail.

## Tech stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Better Auth · PostgreSQL (Neon) · Drizzle ORM · Google Gemini (`@google/genai`) · MCP TypeScript SDK · Zod · Vitest

## Prerequisites

- **Node.js 20.9 or newer** (developed on Node 24) and npm
- A **PostgreSQL** database (developed on [Neon](https://neon.tech))
- A **Google Cloud project**. The hosted Gmail and Calendar MCP servers are in **Developer Preview**: the project must be enrolled, which needs a Google Workspace account (education accounts are eligible). Preview apps only work for users in the same Workspace domain.
- A **Gemini API key** ([Google AI Studio](https://aistudio.google.com/apikey))
- Optional: a **Discord bot** for `discord_post`

## Setup

### 1. Install

```bash
git clone https://github.com/Achilles-Hector-Erasmo/my-chatbot.git
cd my-chatbot
npm install
cp .env.example .env.local
```

Fill in `.env.local` as described below. **Never commit `.env.local`** (it is in `.gitignore`).

### 2. Google Cloud (OAuth + APIs)

1. **APIs & Services → Library**: enable **Google Calendar API, Gmail API, Google Tasks API, Calendar MCP API, Gmail MCP API**. The MCP APIs are separate from the regular ones; without them `tools/list` returns 403.
2. **OAuth consent screen**: add yourself (and demo users) as test users.
3. **Credentials → Create OAuth client ID → Web application**:
   - Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
   - Copy the client ID and secret into `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
4. The app asks for these scopes at sign-in (`src/lib/auth.ts`):
   `calendar.events`, `calendar.calendarlist.readonly`, `calendar.events.freebusy`, `gmail.readonly`, `gmail.compose`, `tasks`.

### 3. Database (Neon)

Create a project and copy two connection strings:
- the **pooled** one into `DATABASE_URL` (used by the app)
- the **direct (unpooled)** one into `DATABASE_URL_UNPOOLED` (used by `drizzle-kit` for migrations)

### 4. Secrets

Generate two random values (run it twice):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Use one for `BETTER_AUTH_SECRET` and the other for `INTERNAL_MCP_SECRET`.

### 5. Discord (optional)

1. [Discord Developer Portal](https://discord.com/developers/applications) → New Application → **Bot** → Reset Token → copy it into `DISCORD_BOT_TOKEN`. No privileged intents needed.
2. **OAuth2 → URL Generator**: scope `bot`, permissions **View Channels** + **Send Messages**; open the URL and add the bot to your server.
3. Discord → Settings → Advanced → **Developer Mode** on; right-click a channel → **Copy Channel ID**.
4. `DISCORD_ALLOWED_CHANNELS={"team-updates":"123456789012345678"}`

Without these two variables the app still works; Gemini simply never sees `discord_post`.

### 6. Run the database migrations

```bash
npm run db:migrate
```

This applies the SQL files in `drizzle/` to the database in `DATABASE_URL_UNPOOLED` (Better Auth tables, plus `conversation`, `message`, `tool_call`, `task` and `task_sync`).

After changing `src/lib/db/schema.ts`, generate a new migration and apply it:

```bash
npm run db:generate
npm run db:migrate
```

`npm run db:studio` opens Drizzle Studio to browse the data.

### 7. Start

```bash
npm run dev
```

Open http://localhost:3000, sign in with Google, and try:
- "What's on my calendar this week?"
- "Show my latest emails about the project"
- "Add a task 'Finish README' due Friday" (an approval card appears in Ask mode)
- "Draft an email to me with subject Test" (a draft, never sent)
- "Post 'Demo at 3pm' to team-updates on Discord" (always asks)

## Environment variables

All variables are validated with Zod at startup (`src/lib/env.ts`); the server refuses to start with a clear message if one is missing or malformed.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Pooled PostgreSQL connection string (app) |
| `DATABASE_URL_UNPOOLED` | for migrations | Direct PostgreSQL connection string (`drizzle-kit`) |
| `BETTER_AUTH_SECRET` | yes | ≥ 32 random characters; signs sessions and encrypts stored OAuth tokens |
| `BETTER_AUTH_URL` | yes | App URL, e.g. `http://localhost:3000` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | yes | Google OAuth client (Web application) |
| `GEMINI_API_KEY` | yes | Gemini API key |
| `GEMINI_MODELS` | yes | Model chain in order, each with optional `:minimal\|low\|medium\|high` (default low; Gemini 4 never gets minimal). Busy (429/500/503/504): retry once, then the next model. No first chunk in 10 s: the next model starts beside it and the first to answer is used, so a slow message can use several requests. If none answers, they are asked again, up to 10 requests per step |
| `GOOGLE_CALENDAR_MCP_URL` | yes | `https://calendarmcp.googleapis.com/mcp/v1` |
| `GOOGLE_GMAIL_MCP_URL` | yes | `https://gmailmcp.googleapis.com/mcp/v1` |
| `OUR_MCP_URL` | yes | Our MCP server, e.g. `http://localhost:3000/api/mcp` |
| `INTERNAL_MCP_SECRET` | yes | ≥ 32 random characters; only our own backend may call `/api/mcp` |
| `DISCORD_BOT_TOKEN` | no | Discord bot token |
| `DISCORD_ALLOWED_CHANNELS` | no | JSON map of channel name → channel ID |

## Scripts and checks

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000 |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | Unit tests (Vitest, no network or database needed) |
| `npx tsc --noEmit` | Type check |
| `npm run lint` | ESLint |
| `npm run db:generate` / `db:migrate` / `db:studio` | Drizzle Kit |

Tests cover the risk policy, approval bookkeeping, tool-result display (including untrusted output), the duplicate-task warning, chat history conversion, the versions of an edited message, date formatting, replies that outlive the page (heartbeat, Stop, polling), the Today panel's grouping and saved tasks, the Google Calendar and Tasks readers, and our MCP server's Tasks and Discord tools (with a fake `fetch`).

## Security

- **Credentials stay on the server.** API keys, the Discord token and Google OAuth tokens never reach the browser. OAuth tokens are stored encrypted (Better Auth `encryptOAuthTokens`).
- **Every API route checks the session** (401 when signed out). Conversations, messages and tool calls are looked up by owner, so another user's ID returns **404**, not their data.
- **Our MCP server** (`/api/mcp`) only accepts requests with the internal secret (timing-safe comparison) and the user's Google token.
- **Tool allowlist**: Gemini only sees the tools listed above. Discord channels come from a server-side allowlist (Gemini sees names, never IDs); posts never ping anyone (`allowed_mentions: { parse: [] }`) and say who requested them.
- **Human in the loop**: write actions are risk-rated (`src/lib/mcp/policy.ts`) and wait for approval according to the chat's mode. Approving runs the **stored** input, exactly once (atomic status update; a double click gets 404).
- **Prompt injection**: the system prompt marks tool output (emails, events) as untrusted data; result links are shown only if they are `https://`.
- **Inputs validated with Zod** on every route and tool.

## What is stored

| Data | Stored in PostgreSQL |
|---|---|
| Your account | Name, email, picture, sessions (with IP address and browser), Google's access and refresh tokens (encrypted), and Google's ID token (not encrypted; it holds your name, email and picture) |
| Chats | Messages (every version of an edited one), and each tool call with its input and its result card. A reply's tool results are kept too, so they can include events, emails and tasks that Gemini read |
| Google Tasks | For each **open** task of the main list: Google's id, the title and the due date, plus when they were last read. Not the notes. A completed or deleted task is removed the next time the home screen loads |
| Google Calendar and Gmail | No copy of their own, only what is part of a chat |

Deleting a chat deletes its messages and tool calls. Deleting a user deletes everything above.

## Error handling

| Situation | What happens |
|---|---|
| Gemini busy (429/500/503/504) or slow (no first chunk in 10 s) | Busy: retries once, then asks the next model in `GEMINI_MODELS`. Slow: starts the next model beside it, uses the first to answer and cancels the others. Shows a notice if a backup model answered |
| No Gemini model answers | "Gemini is busy. Still trying…": all are asked again after 20, 30, 40… s, up to 10 requests per step. Then an error says why (busy, no answer in time, or today's free requests are used up), with Retry |
| Google sign-in expired or missing | "Reconnect Google" banner; chat still works without tools |
| Home screen: Google Tasks fails or takes longer than 15 s | The saved tasks, with "Couldn't reach Google. Saved 2 hours ago." |
| Home screen: Google access has expired or was removed | The saved tasks, with "Saved 3 days ago. Sign in again to update." Events: "Sign in again to see your events." |
| Home screen: the same, but no tasks were ever saved | "Couldn't load your tasks right now.", or "Connect Google to see your tasks and events"; chat still works |
| Home screen: Calendar fails | "Couldn't load your events right now."; the tasks still show |
| Home screen: the tasks can't be saved, or the copy can't be read | The page works without the copy; the server logs the error without the task titles |
| One MCP server down | Its tools are skipped; the others keep working |
| Tool fails | The card shows the error; Gemini is told and explains |
| Stop button | The server ends the reply within about a second and saves it as "(stopped)" |
| Closed tab, reload or lost connection | The reply finishes on the server. The chat shows the text so far and "Still working…" until it's done |
| Reply not finished after 285 s | It ends as "(cut off)", with its text and tool calls saved (Vercel stops a request at 300 s) |
| Server crashes during a reply | After 15 s the reply shows as "(cut off)", with the text saved up to the last second |
| Chat opened again after a reply was cut off | The last reply keeps its error and Retry, and says to check first if an action may have run. Retry keeps the part that arrived and doesn't repeat the question |
| First message of a new chat can't be saved | "Request failed (500)" with Retry. No empty chat is left in the sidebar |
| Message sent, edited or switched to another version while a reply is running in that chat | Refused: "A reply is still running. Wait or press Stop." |
| Message edited after an action ran | The edit box says "Actions that already ran won't be undone." |
| Message sent from a tab that shows an older state of the chat | It continues what that tab shows, as a new version |
| The message it follows no longer exists | Refused: "This chat has changed. Reload the page." |
| Unknown or someone else's conversation | 404 |
| Signed out | 401 / redirect to sign-in |

## Project structure

```
src/app/(auth)/sign-in        Sign-in page
src/app/(chat)/               Chat layout, new chat, /c/[id] conversation
src/app/api/chat              Chat turn: Gemini + tools, NDJSON stream; chat/stop ends a running reply
src/app/api/messages/[id]     One message, polled while its reply runs without a stream
src/app/api/tool-calls/[id]   Approve / reject a pending tool call
src/app/api/conversations     List, rename/mode, delete conversations; [id]/version shows another version of a message
src/app/api/mcp               Our MCP server (Streamable HTTP, stateless)
src/mcp-server/               Our MCP tools: tasks.ts, discord.ts
src/lib/branches.ts           Versions of a message: which messages belong to the one on screen
src/lib/ai/                   Gemini client, agent loop, heartbeat (keep-alive), history, system prompt
src/lib/mcp/                  MCP client, tool allowlist, risk policy, result cards
src/lib/db/                   Drizzle schema, queries
src/lib/google/               Google Tasks and Calendar REST calls
src/lib/today/                Today panel: grouping (overdue, today, next 7 days), comparing the saved tasks with Google's
src/components/today/         Today panel on the home screen
src/components/chat/          Chat UI, approval card, mode picker, result cards
drizzle/                      SQL migrations
docs/                         Phase 0 spike notes, MCP tool snapshot
```

## Known limitations

- Gmail and Calendar MCP are Google **Developer Preview** services: tool names may change, and only users in the enrolled Workspace domain can use them. Use test data only.
- On the Gemini free tier, overloaded models can delay a reply by minutes, and the daily limit can stop the chat until the reset.
- A reply can take at most 285 s, tools included. Closing the tab doesn't cancel it, so in Allow all its tools keep running; press Stop to end it.
- Editing a message doesn't undo what its first version did, and Gemini isn't told about it. Changing "add a task for Monday" to "for Tuesday" leaves two tasks.
- Gmail is drafts only: no email can be sent or deleted from the chat.
- The saved tasks are only as new as your last visit to the home screen, and only the main task list is copied.
- A deleted task can't be restored from the chat. Tasks can't be moved between lists, and a due date can be changed but not removed.

## Troubleshooting

- **`tools/list` returns 403**: enable the Calendar MCP API / Gmail MCP API, and check the OAuth scopes (sign out and in again to re-consent).
- **Vitest fails on Windows with `reading 'config'`**: open the terminal in the project folder with an uppercase drive letter (e.g. `cd ~/Downloads/my-chatbot` in Git Bash), then `npm test`.
