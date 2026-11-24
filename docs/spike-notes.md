# Phase 0 spike notes

## Gemini
- Key: personal AI studio project (free tier unavailable for school managed project)
- Primary: gemini-3.8-flash ; Fallback: gemini-3.6-flash
- Streaming works (scripts/spike-gemini.ts); first chunk ≈ ___ ms
- Free tier: prompts may be used by Google for product training -> therefore use dummy data preferably

## Google Cloud (school project mcp-for-chatbot, number 190247844302)
- OAuth: External + Testing (refresh token expires every 7 days); 'client' settings in Google cloud project marked this as "AI-powered agent"
- APIs enabled: Google Calendar API, Gmail API, Google Tasks API, Calendar MCP API, Gmail MCP API
- Scopes (verified via Google tokeninfo): calendar.events, calendar.calendarlist.readonly, calendar.events.freebusy, gmail.readonly, gmail.compose, tasks
- account.scope in the DB is NOT updated on re-sign-in (Better Auth design) -> use tokeninfo to check instead.

## Hosted MCP servers (docs/mcp-tools-snapshot.json, 2026-11-24)
| Server   | Endpoint                                  | tools/list | tools/call |
|----------|-------------------------------------------|------------|------------|
| Calendar | https://calendarmcp.googleapis.com/mcp/v1 | 200 (9)    | blocked: project not enrolled in Workspace Developer Preview |
| Gmail    | https://gmailmcp.googleapis.com/mcp/v1    | 200 (23)   | blocked: same |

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
  (enrollment is per account AND per project). Application submitted ___ (account + project).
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