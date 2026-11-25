# Phase 0 spike notes

## Gemini
- Key: personal AI studio project (free tier unavailable for school managed project)
- Primary: gemini-3.8-flash ; Fallback: gemini-3.6-flash
- 2026-11-25: new key from a different project (old key: 403, no free tier for its project)
- gemini-3.6-flash streams: first chunk 25.5 s (one run, under load); gemini-3.8-flash: 503 high demand
- Fallback model is used on 429 and 503 (confirmed in /api/chat)
- Free tier: prompts may be used by Google for product training -> therefore use dummy data preferably

## Google Cloud (school project mcp-for-chatbot, number 190247844302)
- OAuth: External + Testing (refresh token expires every 7 days); 'client' settings in Google cloud project marked this as "AI-powered agent"
- APIs enabled: Google Calendar API, Gmail API, Google Tasks API, Calendar MCP API, Gmail MCP API
- Scopes (verified via Google tokeninfo): calendar.events, calendar.calendarlist.readonly, calendar.events.freebusy, gmail.readonly, gmail.compose, tasks
- account.scope in the DB is NOT updated on re-sign-in (Better Auth design) -> use tokeninfo to check instead.

## Hosted MCP servers (docs/mcp-tools-snapshot.json, 2026-11-24)
| Server   | Endpoint                                  | tools/list | tools/call |
|----------|-------------------------------------------|------------|------------|
| Calendar | https://calendarmcp.googleapis.com/mcp/v1 | 200 (9)    | works: list events |
| Gmail    | https://gmailmcp.googleapis.com/mcp/v1    | 200 (23)   | works: list_labels |

Calendar tools (by annotation):
- read-only: list_events, get_event, list_calendars, suggest_time, search_events
- write: create_event, update_event, respond_to_event
- destructive: delete_event

Gmail tools (by annotation):
- read-only: list_drafts, get_draft, get_thread, get_message, search_threads, list_labels
- write: create_draft, create_label, label_thread, label_message, update_message_labels,
  untrash_thread, untrash_message, unmark_thread_spam, unmark_message_spam
- destructive: trash_*, mark_*_spam, unlabel_*, apply_sensitive_*_label
- No send tool. create_draft args: to, cc, bcc, subject, body, htmlBody, attachments,
  includeSignature, replyToMessageId (attachments listed despite docs saying unsupported → test later).

## Findings
- Each hosted MCP server is a separate service (calendarmcp / gmailmcp.googleapis.com) that must be
  enabled in addition to the regular API (Gmail MCP API was disabled → tools/list 403).
- Calendar tools/list 403 fixed by adding calendarlist.readonly + events.freebusy.
- tools/call requires the Cloud PROJECT to be enrolled in the Workspace Developer Preview
  (enrollment is per account AND per project). Application submitted 2026-11-24 (account + project). => Approved 2026-11-24.
- Preview terms: no public apps / no users outside the school domain before GA; Google may use
  data sent through preview APIs → test data only.
- Local Wi-Fi unstable (connect 63 ms → 1.6 s spikes, occasional timeouts); db pool fails in 10 s.

## Tasks
- tasksmcp.googleapis.com answers tools/list, but no Tasks MCP service in the Marketplace and no
  docs → treated as unreleased; NOT used.
- Decision: own MCP tool src/mcp-server/tasks.ts → Google Tasks REST API (tasks.googleapis.com).

## Decisions for Phase 3 (Final MCP integration)
- Allow (read): list_events, get_event, list_calendars, search_events, suggest_time,
  search_threads, get_thread, get_message, list_drafts, get_draft
- Allow (write, needs approval per policy): create_event, update_event, create_draft
  (respond_to_event: decide later)
- Not allowed: delete_event; all Gmail label/trash/spam tools
- Risk input for policy.ts: readOnlyHint → read_only; destructiveHint → high; other writes → low/high
- Fallback if preview access fails: own Gmail/Calendar tools on the REST APIs (same pattern as tasks.ts)

## Decision update (2026-11-24)
- Developer Preview approved for project 190247844302 (email 2026-11-24); tools/call re-tested: works (list_events, list_labels); create_draft not confirmed yet, test in Phase 3
- Phase 3 plan (hybrid): one MCP client + registry, two kinds of server:
  - hosted (Google): Calendar + Gmail via calendarmcp / gmailmcp, Google access token as Bearer
  - own (/api/mcp): Tasks; Discord in Phase 4
- Phase 3b (optional / mentor's call): own Calendar + Gmail tools on the REST APIs (same 6 scopes),
  swapped in through the registry; the snapshot is the template for names and schemas.
- Preview terms still apply: school-domain users only, test data only, APIs may change before GA.
- Discord: no official MCP server; own discord_post via bot (Create Message, v10), allowed_mentions parse:[].
- Tool errors return HTTP 200 + isError:true (e.g. create_draft "Invalid email address") →
  agent loop must check isError and hand the text back to the model.
- Results include structuredContent (JSON) → use it for cards instead of parsing text.
- list_events: default window now→+7 days; timestamps without Z / offset.
- ~4–6 s per spike request (includes DB + token lookups; not broken down) → reuse one MCP connection per turn in Phase 3.

