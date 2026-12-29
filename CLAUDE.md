@AGENTS.md
@docs/roadmap.md

# my-chatbot
AI productivity assistant: chat with Google Calendar, Gmail, Google Tasks and Discord through MCP tools.
See README.md for the architecture, setup and environment variables. Status, build order and feature cards: docs/roadmap.md.

## File boundaries
- Create, edit and delete files only inside this repo.
- Put scratch files in `.scratch/` (gitignored), never in Downloads or the home folder.
- Ask before deleting or moving any file.

## Commands
- `npm test`, `npm run lint`, `npx tsc --noEmit`: run all three after every change.
- If every test file fails with "reading 'config'", the path has a lowercase drive letter (`c:`). Run from `C:\...` instead.
- In a fresh copy without `.next/` (git archive, new worktree), run `npx next typegen` first, or tsc can't find `PageProps`, `LayoutProps` or `RouteContext`.

## How to work here
- Explain the plan and wait for my OK before writing code.
- Small diffs, one concern at a time. Don't commit or push unless I ask.
- Put logic in pure modules with tests beside them (`fallback.ts` + `fallback.test.ts`).
- Prefer server components and native HTML over client JavaScript. Ask before adding a dependency.
- Use the colour tokens from `src/app/globals.css`, never hard-coded colours.

## Batches (iterative additions)
- One batch = one card in docs/roadmap.md = one branch from `main` (`fix/…` or `feat/…`), one commit per concern, one PR.
- Before coding, read the card and ask about anything it leaves open (its "Open" lines). Don't guess product decisions.
- In the same PR, update the card's status in docs/roadmap.md and note any new decision there.
- A new idea goes into docs/roadmap.md as a card (template at the bottom), not straight into code.

## Deployment
- Every merge to `main` redeploys the live site (Vercel Hobby). Environment variable changes need a redeploy.
- Chat route handlers have `maxDuration = 300` seconds, the most on Hobby (needs Fluid Compute). Hobby cron jobs run at most once a day.

## Ask me first
- `npm run db:migrate`: treat the local database as the live one. Say which card needs a new table or column.
- Changes to `src/lib/auth.ts`, `src/lib/mcp/policy.ts`, or `claimToolCall` / `settleToolCall` in `src/lib/db/queries.ts`.
- Never edit a migration that has already been applied.

## Never
- Print, log or commit values from `.env.local`.
- Trust tool input from the browser: approvals run the input stored in the database.
