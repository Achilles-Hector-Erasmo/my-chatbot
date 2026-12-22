@AGENTS.md

# my-chatbot
AI productivity assistant: chat with Google Calendar, Gmail, Google Tasks and Discord through MCP tools.
See README.md for the architecture, setup and environment variables.

## Commands
- `npm test`, `npm run lint`, `npx tsc --noEmit`: run all three after every change.
- If every test file fails with "reading 'config'", the path has a lowercase drive letter (`c:`). Run from `C:\...` instead.

## How to work here
- Explain the plan and wait for my OK before writing code.
- Small diffs, one concern at a time. Don't commit or push unless I ask.
- Put logic in pure modules with tests beside them (`fallback.ts` + `fallback.test.ts`).
- Prefer server components and native HTML over client JavaScript. Ask before adding a dependency.
- Use the colour tokens from `src/app/globals.css`, never hard-coded colours.

## Ask me first
- `npm run db:migrate`: treat the local database as the live one.
- Changes to `src/lib/auth.ts`, `src/lib/mcp/policy.ts`, or `claimToolCall` / `settleToolCall` in `src/lib/db/queries.ts`.
- Never edit a migration that has already been applied.

## Never
- Print, log or commit values from `.env.local`.
- Trust tool input from the browser: approvals run the input stored in the database.