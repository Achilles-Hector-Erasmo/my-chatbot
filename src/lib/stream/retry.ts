// Retry after a failed reply: once an empty reply is out of the way, the user's message is the last one.
// Retry must not add it twice. Shared by startTurn (database rows) and ChatView (bubbles), so no server-only imports.
type Last = { role: string; content: string } | undefined;

export const isRepeatOf = (last: Last, text: string) => last?.role === "user" && last.content === text;

type Reply = { role: string; content: string; parts: unknown[] | null; status: string };

/** A reply that ended before it produced anything. Retry replaces it. One with text stays: it may be worth reading. */
export const isEmptyReply = ({ role, content, parts, status }: Reply) =>
  role === "assistant" && (status === "interrupted" || status === "streaming") && !content && !parts?.length;
