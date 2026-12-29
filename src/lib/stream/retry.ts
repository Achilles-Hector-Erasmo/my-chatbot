// Retry sends the last question again. It must not be saved or shown twice.
// Shared by startTurn (database rows) and ChatView (bubbles), so no server-only imports.
type Asked = { role: string; content: string; status: string };

const UNFINISHED = ["interrupted", "cut_off", "streaming"]; // startTurn refuses while a reply really runs, so "streaming" is a dead one

/** The last question is this one, and no reply to it was finished: a Retry doesn't add it again. */
export function isAlreadyAsked(messages: Asked[], text: string) {
  const asked = messages.findLastIndex((m) => m.role === "user");
  return messages[asked]?.content === text && messages.slice(asked + 1).every((m) => UNFINISHED.includes(m.status));
}

type Reply = { role: string; content: string; parts: unknown[] | null; status: string };

/** A reply that ended before it produced anything. Retry replaces it. One with text stays: it may be worth reading. */
export const isEmptyReply = ({ role, content, parts, status }: Reply) =>
  role === "assistant" && (status === "interrupted" || status === "streaming") && !content && !parts?.length;
