// Retry after a failed reply: the failed reply saved nothing, so the user's message is still the last one.
// Retry must not add it twice. Shared by /api/chat (database rows) and ChatView (bubbles), so no server-only imports.
type Last = { role: string; content: string } | undefined;

export const isRepeatOf = (last: Last, text: string) => last?.role === "user" && last.content === text;